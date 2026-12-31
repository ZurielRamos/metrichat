import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ImportJob, ImportJobStatus, ImportEntity, DeduplicateConfig, ValidationRule } from './entities/import-job.entity';
import { ImportError } from './entities/import-error.entity';
import { MappingTemplate } from '../upload/mapping-template.entity';
import { FileStoreService } from './file-store.service';
import { ParseProcessor } from './processors/parse.processor';
import { TransformProcessor } from './processors/transform.processor';
import { ValidateProcessor } from './processors/validate.processor';
import { DeduplicateProcessor, assertMatchFields, contactDisplayName, effectiveMatchFields } from './processors/deduplicate.processor';
import { LoadProcessor } from './processors/load.processor';
import { normalizeCountryCode } from '../common/phone.util';

/**
 * Quien sabe ejecutar la importación de un tipo distinto de contactos (por
 * ejemplo, Empresas). Se registra desde su propio módulo para no crear una
 * dependencia circular con el ETL.
 */
export interface ImportEntityHandler {
  execute(jobId: string, fileId: string): Promise<void>;
}

@Injectable()
export class EtlService {
  private readonly handlers = new Map<ImportEntity, ImportEntityHandler>();

  constructor(
    @InjectRepository(ImportJob)
    private readonly jobRepo: Repository<ImportJob>,
    @InjectRepository(ImportError)
    private readonly errorRepo: Repository<ImportError>,
    @InjectRepository(MappingTemplate)
    private readonly templateRepo: Repository<MappingTemplate>,
    @InjectQueue('etl')
    private readonly etlQueue: Queue,
    private readonly fileStore: FileStoreService,
    private readonly parseProcessor: ParseProcessor,
    private readonly transformProcessor: TransformProcessor,
    private readonly validateProcessor: ValidateProcessor,
    private readonly deduplicateProcessor: DeduplicateProcessor,
    private readonly loadProcessor: LoadProcessor,
  ) {}

  registerEntityHandler(entity: ImportEntity, handler: ImportEntityHandler): void {
    this.handlers.set(entity, handler);
  }

  /** Encola la ejecución de un trabajo ya creado (lo procesa el worker). */
  async enqueueImport(jobId: string, fileId: string): Promise<void> {
    await this.etlQueue.add('process-import', { jobId, fileId }, { attempts: 1, removeOnComplete: true, removeOnFail: false });
  }

  // ===========================
  // FILE MANAGEMENT
  // ===========================

  parseFile(file: Express.Multer.File): { headers: string[]; preview: Record<string, string>[]; totalRows: number; fileId: string } {
    const result = this.parseProcessor.parseFile(file.buffer, file.originalname);

    // Store to disk, not RAM
    const fileId = this.fileStore.store(result.data, {
      headers: result.headers,
      fileName: file.originalname,
      fileSize: file.size,
      fileType: file.originalname.split('.').pop()?.toLowerCase() || 'csv',
    });

    return {
      headers: result.headers,
      preview: result.data.slice(0, 10),
      totalRows: result.totalRows,
      fileId,
    };
  }

  /** Async parse: saves raw file to disk, creates a job, and queues parsing */
  async parseFileAsync(file: Express.Multer.File, tenantId?: string, entity: ImportEntity = 'contacts'): Promise<ImportJob> {
    if (!file || !file.buffer) {
      throw new BadRequestException('No se recibió el archivo o excede el tamaño máximo permitido (50MB)');
    }

    const fileType = file.originalname.split('.').pop()?.toLowerCase() || 'csv';

    // Save raw file to disk to avoid sending large buffers through Redis
    const rawFileId = this.fileStore.storeRawFile(file.buffer, file.originalname);

    // Create job in 'parsing' state
    const job = this.jobRepo.create({
      tenantId: tenantId || '',
      entity,
      status: 'parsing' as any,
      currentPhase: 'parsing',
      progress: 0,
      fileName: file.originalname,
      fileSize: file.size,
      fileType,
      totalRows: 0,
    });
    const savedJob = await this.jobRepo.save(job);

    // Queue the parse work — only pass file reference, not the buffer
    await this.etlQueue.add('parse-file', {
      jobId: savedJob.id,
      rawFileId,
      originalname: file.originalname,
      size: file.size,
    }, { attempts: 1, removeOnComplete: true, removeOnFail: false });

    return savedJob;
  }

  /** Called by worker after parsing is done */
  async completeParseJob(jobId: string, fileId: string, headers: string[], totalRows: number, preview: Record<string, string>[]): Promise<void> {
    const job = await this.jobRepo.findOneBy({ id: jobId });
    if (!job) return;

    job.status = 'awaiting_mapping' as any;
    job.currentPhase = null;
    job.progress = 100;
    job.fileId = fileId;
    job.parsedHeaders = headers;
    job.parsedPreview = preview;
    job.totalRows = totalRows;
    await this.jobRepo.save(job);
  }

  /** Get the active (parsing or awaiting_mapping) job for a tenant — only recent (last 6 hours) */
  async getActiveJob(tenantId: string, entity: ImportEntity = 'contacts'): Promise<ImportJob | null> {
    const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const job = await this.jobRepo
      .createQueryBuilder('job')
      .where('job.tenant_id = :tenantId', { tenantId })
      .andWhere('job.entity = :entity', { entity })
      .andWhere('job.status IN (:...statuses)', {
        statuses: ['parsing', 'awaiting_mapping', 'pending', 'transforming', 'validating', 'deduplicating', 'loading'],
      })
      .andWhere('job.created_at > :since', { since: sixHoursAgo })
      .orderBy('job.created_at', 'DESC')
      .getOne();

    if (!job) return null;

    // If the job needs its file and the file has expired, auto-cancel it
    if (job.status === 'awaiting_mapping' && job.fileId && !this.fileStore.exists(job.fileId)) {
      job.status = 'cancelled' as any;
      job.errorMessage = 'Archivo expiró. Sube el archivo nuevamente.';
      job.completedAt = new Date();
      job.currentPhase = null;
      await this.jobRepo.save(job);
      return null;
    }

    return job;
  }

  /** Mark a parse job as failed */
  async failParseJob(jobId: string, message: string): Promise<void> {
    const job = await this.jobRepo.findOneBy({ id: jobId });
    if (!job) return;
    job.status = 'failed';
    job.errorMessage = message;
    job.completedAt = new Date();
    job.currentPhase = null;
    await this.jobRepo.save(job);
  }

  getTargetFields() {
    return this.transformProcessor.getTargetFields();
  }

  getFileRowCount(fileId: string): number {
    const meta = this.fileStore.getMeta(fileId);
    return meta?.totalRows || 0;
  }

  // ===========================
  // PREVIEW & VALIDATION
  // ===========================

  validatePreview(
    fileId: string,
    tenantId: string,
    mapping: Record<string, string[]>,
    transforms?: Record<string, any>,
    validationRules?: ValidationRule[],
    defaultCountryCode?: string,
  ) {
    const meta = this.fileStore.getMeta(fileId);
    if (!meta) throw new BadRequestException('Archivo no encontrado. Puede haber expirado.');

    // Read only first 100 rows for preview
    const sampleRows = this.fileStore.readSlice(fileId, 0, 100);
    const transformed = this.transformProcessor.transformBatch(sampleRows, mapping, transforms, undefined, { defaultCountryCode });

    const rules = validationRules || this.validateProcessor.generateDefaultRules(Object.keys(mapping));
    const result = this.validateProcessor.validateBatch(transformed, rules);

    return {
      totalRows: meta.totalRows,
      sampleSize: sampleRows.length,
      ...result.summary,
      errors: result.errors.slice(0, 50),
      warnings: result.warnings.slice(0, 50),
      validationRules: rules,
    };
  }

  async deduplicatePreview(
    fileId: string,
    tenantId: string,
    mapping: Record<string, string[]>,
    transforms?: Record<string, any>,
    matchFields?: string[],
    fuzzyMatch?: boolean,
    fuzzyThreshold?: number,
    defaultCountryCode?: string,
  ) {
    const meta = this.fileStore.getMeta(fileId);
    if (!meta) throw new BadRequestException('Archivo no encontrado. Puede haber expirado.');
    assertMatchFields(matchFields);

    // Smart sampling: analyze up to 200 rows spread across the file
    const totalRows = meta.totalRows;
    const sampleSize = Math.min(200, totalRows);
    let sampleRows: Record<string, string>[];

    if (totalRows <= 200) {
      // Small file: analyze everything
      sampleRows = this.fileStore.readSlice(fileId, 0, totalRows);
    } else {
      // Large file: take rows from beginning, middle, and end for representative sample
      const headCount = Math.ceil(sampleSize * 0.4);
      const midStart = Math.floor(totalRows / 2) - Math.ceil(sampleSize * 0.2);
      const midCount = Math.ceil(sampleSize * 0.3);
      const tailStart = totalRows - Math.ceil(sampleSize * 0.3);
      const tailCount = Math.ceil(sampleSize * 0.3);

      const head = this.fileStore.readSlice(fileId, 0, headCount);
      const mid = this.fileStore.readSlice(fileId, midStart, midCount);
      const tail = this.fileStore.readSlice(fileId, tailStart, tailCount);
      sampleRows = [...head, ...mid, ...tail];
    }

    const transformed = this.transformProcessor.transformBatch(sampleRows, mapping, transforms, undefined, { defaultCountryCode });

    const config: DeduplicateConfig = {
      matchFields: effectiveMatchFields(matchFields),
      strategy: 'merge_non_empty',
      fuzzyMatch: fuzzyMatch || false,
      fuzzyThreshold: fuzzyThreshold || 0.8,
    };

    const result = await this.deduplicateProcessor.detectDuplicates(transformed, config, tenantId);

    // Extrapolate to full file if we only sampled
    const dupRate = sampleRows.length > 0 ? result.summary.duplicates / sampleRows.length : 0;
    const rejectRate = sampleRows.length > 0 ? result.summary.rejected / sampleRows.length : 0;
    const estimatedTotalDuplicates = totalRows <= 200
      ? result.summary.duplicates
      : Math.round(dupRate * totalRows);
    const estimatedRejected = totalRows <= 200 ? result.summary.rejected : Math.round(rejectRate * totalRows);
    const estimatedNew = totalRows - estimatedTotalDuplicates - estimatedRejected;

    return {
      totalSample: sampleRows.length,
      totalRows,
      total: result.summary.total,
      new: totalRows <= 200 ? result.summary.new : estimatedNew,
      duplicatesCount: totalRows <= 200 ? result.summary.duplicates : estimatedTotalDuplicates,
      isEstimate: totalRows > 200,
      sampleDupRate: Math.round(dupRate * 100),
      // Filas que no se importarán por repetirse en el archivo o chocar con otro contacto.
      rejectedCount: estimatedRejected,
      rejected: result.rejected.slice(0, 10).map((r) => ({
        rowNumber: r.rowNumber,
        reason: r.reason,
        value: r.value,
        existing: r.existing ? { id: r.existing.id, name: contactDisplayName(r.existing) } : null,
      })),
      duplicates: result.duplicates.slice(0, 5).map((d) => ({
        rowNumber: d.rowNumber,
        matchedOn: d.matchedOn,
        confidence: d.confidence,
        incoming: d.incomingRecord,
        existing: {
          id: d.existingRecord.id,
          firstName: d.existingRecord.firstName,
          lastName: d.existingRecord.lastName,
          phone: d.existingRecord.phone,
          countryCode: d.existingRecord.countryCode,
          email: d.existingRecord.email,
        },
      })),
    };
  }

  // ===========================
  // JOB EXECUTION
  // ===========================

  async createImportJob(params: {
    tenantId: string;
    fileId: string;
    mapping: Record<string, string[]>;
    transforms?: Record<string, any>;
    matchFields?: string[];
    deduplicateStrategy?: string;
    overwriteFields?: string[];
    fuzzyMatch?: boolean;
    fuzzyThreshold?: number;
    validationRules?: ValidationRule[];
    templateName?: string;
    headers?: string[];
    defaultStatus?: string;
    defaultCountryCode?: string;
    createdBy?: string;
  }, options: { enqueue?: boolean } = {}): Promise<ImportJob> {
    const meta = this.fileStore.getMeta(params.fileId);
    if (!meta) throw new BadRequestException('Archivo no encontrado. Puede haber expirado.');
    assertMatchFields(params.matchFields);
    // Primera barrera contra importar dos veces el mismo archivo (la segunda es el índice único).
    const previous = await this.jobRepo
      .createQueryBuilder('job')
      .where('job.file_id = :fileId', { fileId: params.fileId })
      .andWhere('job.status NOT IN (:...free)', { free: ['parsing', 'awaiting_mapping', 'failed', 'cancelled'] })
      .getOne();
    if (previous) {
      throw new ConflictException('Este archivo ya se está importando o ya se importó. Revisa el resultado antes de volver a subirlo.');
    }

    // Save template if applicable
    if (params.templateName && params.headers) {
      await this.saveTemplate(params.templateName, params.mapping, params.tenantId, params.headers, params.transforms);
    }

    // Teléfono y email se revisan siempre: nunca dos contactos con el mismo teléfono o email.
    const deduplicateConfig: DeduplicateConfig = {
      matchFields: effectiveMatchFields(params.matchFields),
      strategy: (params.deduplicateStrategy as any) || 'merge_non_empty',
      overwriteFields: params.overwriteFields,
      fuzzyMatch: params.fuzzyMatch || false,
      fuzzyThreshold: params.fuzzyThreshold || 0.8,
    };

    const job = this.jobRepo.create({
      tenantId: params.tenantId,
      status: 'pending' as ImportJobStatus,
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      fileType: meta.fileType,
      mapping: params.mapping,
      transforms: params.transforms || null,
      deduplicateConfig,
      defaultStatus: params.defaultStatus?.trim() || null,
      defaultCountryCode: normalizeCountryCode(params.defaultCountryCode),
      validationRules: params.validationRules || null,
      totalRows: meta.totalRows,
      createdBy: params.createdBy || null,
      fileId: params.fileId,
      // Orden de las columnas del archivo, para el informe de filas no importadas.
      parsedHeaders: params.headers?.length ? params.headers : null,
    });

    let savedJob: ImportJob;
    try {
      savedJob = await this.jobRepo.save(job);
    } catch (error: any) {
      // uq_import_jobs_file_run: este archivo ya tiene una importación en curso o terminada.
      if (error?.code === '23505') {
        throw new ConflictException('Este archivo ya se está importando o ya se importó. Revisa el resultado antes de volver a subirlo.');
      }
      throw error;
    }

    // La importación síncrona ejecuta el job en la misma petición; si además se encolara,
    // el worker lo correría otra vez y dejaría en 0 el contador de creados.
    if (options.enqueue !== false) {
      await this.etlQueue.add('process-import', {
        jobId: savedJob.id,
        fileId: params.fileId,
      }, { attempts: 1, removeOnComplete: true, removeOnFail: false });
    }

    return savedJob;
  }

  /**
   * Ejecuta el pipeline ETL procesando el archivo en chunks.
   * Nunca carga todo el archivo en RAM de una sola vez.
   */
  async executeJob(jobId: string, fileId: string): Promise<void> {
    const job = await this.jobRepo.findOneBy({ id: jobId });
    if (!job) throw new NotFoundException(`Job ${jobId} not found`);

    // Importaciones que no son de contactos las ejecuta su propio módulo.
    if (job.entity && job.entity !== 'contacts') {
      const handler = this.handlers.get(job.entity);
      if (!handler) {
        await this.failJob(job, `No hay un importador registrado para "${job.entity}"`);
        this.fileStore.delete(fileId);
        return;
      }
      await handler.execute(jobId, fileId);
      return;
    }

    // === GUARDA DE IDEMPOTENCIA ===
    // BullMQ puede volver a entregar un job que quedó "stalled", y con varias instancias dos
    // workers podrían leerlo a la vez. Solo se ejecuta un job 'pending', y se reclama con un
    // UPDATE condicional: si dos ejecuciones llegan juntas, solo una cambia el estado y sigue.
    if (job.status !== 'pending') {
      console.warn(`[ETL] Job ${jobId} está en '${job.status}'. Se omite la ejecución (idempotencia).`);
      return;
    }

    const startTime = Date.now();
    const claim = await this.jobRepo
      .createQueryBuilder()
      .update(ImportJob)
      .set({ status: 'transforming', currentPhase: 'transforming', progress: 5, startedAt: new Date(startTime) })
      .where('id = :id AND status = :pending', { id: jobId, pending: 'pending' })
      .execute();
    if (!claim.affected) {
      console.warn(`[ETL] Job ${jobId} ya lo tomó otra ejecución. Se omite (idempotencia).`);
      return;
    }
    job.startedAt = new Date(startTime);
    job.status = 'transforming';
    job.currentPhase = 'transforming';
    job.progress = 5;

    // Solo quien reclamó el job puede marcarlo fallido (si no, pisaría el resultado de otra ejecución).
    if (!this.fileStore.exists(fileId)) {
      await this.failJob(job, 'Archivo expiró antes de procesarse. Reintente la importación.');
      return;
    }

    try {
      const meta = this.fileStore.getMeta(fileId)!;
      const CHUNK_SIZE = 5000;
      const totalChunks = Math.ceil(meta.totalRows / CHUNK_SIZE);

      let allValid: Record<string, unknown>[] = [];
      let totalErrors = 0;
      let totalWarnings = 0;
      const rules = job.validationRules || this.validateProcessor.generateDefaultRules(Object.keys(job.mapping!));
      // Número de fila y datos originales de cada registro, para el informe de lo no importado.
      const origin = new WeakMap<Record<string, unknown>, { rowNumber: number; raw: Record<string, string> }>();
      const rowNumberOf = (record: Record<string, unknown>, index: number) => origin.get(record)?.rowNumber ?? index + 1;

      // === PHASES 1 & 2: Transform + Validate (chunked) ===
      job.status = 'validating';
      job.currentPhase = 'validating';
      await this.jobRepo.save(job);

      const allErrors: ImportError[] = [];
      const MAX_STORED_ERRORS = 5000;

      await this.fileStore.processChunked(fileId, CHUNK_SIZE, async (chunk, chunkIdx) => {
        const transformed = this.transformProcessor.transformBatch(chunk, job.mapping!, job.transforms || undefined, undefined, {
          defaultCountryCode: job.defaultCountryCode,
        });
        transformed.forEach((record, i) => origin.set(record, { rowNumber: chunkIdx * CHUNK_SIZE + i + 1, raw: chunk[i] }));

        const validation = this.validateProcessor.validateBatch(transformed, rules, chunkIdx * CHUNK_SIZE);
        allValid.push(...validation.validRecords);
        totalErrors += validation.summary.invalid;
        totalWarnings += validation.summary.warnings;

        for (const err of validation.errors) {
          if (allErrors.length >= MAX_STORED_ERRORS) break;
          allErrors.push(
            this.errorRepo.create({
              jobId: job.id,
              rowNumber: err.rowNumber,
              field: err.field,
              severity: err.severity,
              phase: 'validation',
              message: err.message,
              originalValue: err.originalValue,
              suggestedValue: err.suggestedValue,
              rowData: chunk[err.rowNumber - chunkIdx * CHUNK_SIZE - 1] ?? null,
            }),
          );
        }

        job.progress = Math.round(5 + ((chunkIdx + 1) / totalChunks) * 40);
        await this.jobRepo.save(job);
      });

      job.validRows = allValid.length;
      job.errorRows = totalErrors;
      await this.saveInBatches(allErrors);

      // === PHASES 3 & 4: Deduplicate + Load ===
      // Una importación a la vez por cuenta: si dos corrieran juntas, ambas podrían ver que un
      // email no existe y crearlo las dos.
      const lock = this.jobRepo.manager.connection.createQueryRunner();
      await lock.connect();
      await lock.query('SELECT pg_advisory_lock(hashtext($1))', [`etl-load:${job.tenantId}`]);
      let loadResult: Awaited<ReturnType<LoadProcessor['loadNewRecords']>>;
      try {
        job.status = 'deduplicating';
        job.currentPhase = 'deduplicating';
        job.progress = 50;
        await this.jobRepo.save(job);

        // Teléfono y email se revisan siempre, aunque no se hayan elegido.
        const dedupConfig: DeduplicateConfig = job.deduplicateConfig ?? {
          matchFields: ['phone', 'email'],
          strategy: 'merge_non_empty',
          fuzzyMatch: false,
          fuzzyThreshold: 0.8,
        };
        const dedup = await this.deduplicateProcessor.detectDuplicates(allValid, dedupConfig, job.tenantId, 0, 2000, rowNumberOf);
        job.duplicateRows = dedup.summary.duplicates;
        job.progress = 65;
        await this.jobRepo.save(job);

        job.status = 'loading';
        job.currentPhase = 'loading';
        job.progress = 70;
        await this.jobRepo.save(job);

        loadResult = await this.loadProcessor.loadNewRecords(dedup.newRecords, job.tenantId, job.defaultStatus || undefined, 1000, rowNumberOf);
        job.createdRecords = loadResult.created;
        job.progress = 85;
        await this.jobRepo.save(job);

        const dupResult = await this.loadProcessor.loadDuplicateUpdates(
          dedup.duplicates,
          dedupConfig.strategy,
          dedupConfig.overwriteFields,
        );
        job.updatedRecords = dupResult.updated;
        // Sin importar: rechazadas por duplicado, rechazadas por la BD y existentes sin cambios.
        job.skippedRecords = dedup.rejected.length + loadResult.skipped + dupResult.skipped;

        const notImported = [
          ...dedup.rejected,
          ...loadResult.notLoaded,
          ...dupResult.notLoaded,
        ].map((row) =>
          this.errorRepo.create({
            jobId: job.id,
            rowNumber: row.rowNumber,
            field: row.field,
            severity: 'info',
            phase: 'deduplicate',
            message: row.reason,
            originalValue: row.value,
            suggestedValue: row.existing ? contactDisplayName(row.existing) : null,
            recordId: row.existing?.id ?? null,
            rowData: origin.get(row.record)?.raw ?? null,
          }),
        );
        const loadErrors = [...loadResult.errors, ...dupResult.errors].slice(0, 200).map((err) =>
          this.errorRepo.create({
            jobId: job.id, rowNumber: err.rowNumber, field: null,
            severity: 'error', phase: 'load', message: err.message,
            originalValue: null, suggestedValue: null,
          }),
        );
        await this.saveInBatches([...notImported, ...loadErrors]);
        loadResult.errors.push(...dupResult.errors);
      } finally {
        await lock.query('SELECT pg_advisory_unlock(hashtext($1))', [`etl-load:${job.tenantId}`]).catch(() => undefined);
        await lock.release();
      }

      // === COMPLETE ===
      job.completedAt = new Date();
      job.durationMs = Date.now() - startTime;
      job.progress = 100;
      job.currentPhase = null;
      job.status = (job.errorRows > 0 || job.skippedRecords > 0 || loadResult.errors.length > 0) ? 'completed_with_errors' : 'completed';
      await this.jobRepo.save(job);

    } catch (error: any) {
      await this.failJob(job, error.message || 'Error desconocido durante el procesamiento');
    } finally {
      this.fileStore.delete(fileId);
    }
  }

  async executeSynchronous(params: {
    tenantId: string;
    fileId: string;
    mapping: Record<string, string[]>;
    transforms?: Record<string, any>;
    matchFields?: string[];
    deduplicateStrategy?: string;
    overwriteFields?: string[];
    fuzzyMatch?: boolean;
    fuzzyThreshold?: number;
    validationRules?: ValidationRule[];
    templateName?: string;
    headers?: string[];
    defaultStatus?: string;
    defaultCountryCode?: string;
  }): Promise<ImportJob> {
    const job = await this.createImportJob(params, { enqueue: false });
    await this.executeJob(job.id, params.fileId);
    return this.jobRepo.findOneByOrFail({ id: job.id });
  }

  // ===========================
  // JOB MANAGEMENT
  // ===========================

  async getJob(jobId: string): Promise<ImportJob> {
    const job = await this.jobRepo.findOneBy({ id: jobId });
    if (!job) throw new NotFoundException(`Job ${jobId} not found`);
    return job;
  }

  async getJobErrors(jobId: string, page = 1, limit = 50, notImportedOnly = false): Promise<{ data: ImportError[]; total: number }> {
    const [data, total] = await this.errorRepo.findAndCount({
      // Las advertencias no impiden importar la fila; lo demás (errores y rechazos) sí.
      where: notImportedOnly ? { jobId, severity: In(['error', 'info']) } : { jobId },
      order: { rowNumber: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  async getJobHistory(tenantId: string, page = 1, limit = 20, entity: ImportEntity = 'contacts'): Promise<{ data: ImportJob[]; total: number }> {
    const [data, total] = await this.jobRepo.findAndCount({
      where: { tenantId, entity },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  async cancelJob(jobId: string): Promise<ImportJob> {
    const job = await this.getJob(jobId);
    if (['completed', 'failed', 'cancelled'].includes(job.status)) {
      throw new BadRequestException('No se puede cancelar un job que ya finalizó');
    }
    job.status = 'cancelled';
    job.completedAt = new Date();
    job.currentPhase = null;
    return this.jobRepo.save(job);
  }

  // ===========================
  // TEMPLATES
  // ===========================

  async getTemplates(tenantId?: string): Promise<MappingTemplate[]> {
    const where: any = {};
    if (tenantId) where.tenantId = tenantId;
    return this.templateRepo.find({ where, order: { isDefault: 'DESC', updatedAt: 'DESC' } });
  }

  async getTemplateByStructure(tenantId: string, headers: string[], entity: ImportEntity = 'contacts'): Promise<MappingTemplate | null> {
    const structureHash = this.generateStructureHash(headers, entity);
    return this.templateRepo.findOne({ where: { tenantId, structureHash }, order: { updatedAt: 'DESC' } });
  }

  async saveTemplate(
    name: string,
    mapping: Record<string, string[]>,
    tenantId?: string,
    headers?: string[],
    transforms?: Record<string, any>,
    entity: ImportEntity = 'contacts',
  ): Promise<MappingTemplate> {
    const structureHash = headers ? this.generateStructureHash(headers, entity) : null;

    if (structureHash && tenantId) {
      const existing = await this.templateRepo.findOne({ where: { tenantId, structureHash } });
      if (existing) {
        existing.mapping = mapping;
        existing.name = name;
        existing.structureHeaders = headers || null as any;
        existing.transforms = transforms || null;
        return this.templateRepo.save(existing);
      }
    }

    const template = this.templateRepo.create({
      name, mapping,
      tenantId: tenantId || undefined,
      structureHash: structureHash || undefined,
      structureHeaders: headers || undefined,
      transforms: transforms || undefined,
    });
    return this.templateRepo.save(template as MappingTemplate);
  }

  async deleteTemplate(id: string): Promise<{ deleted: boolean }> {
    await this.templateRepo.delete(id);
    return { deleted: true };
  }

  // ===========================
  // HELPERS
  // ===========================

  /**
   * CSV con las filas que no se importaron: una línea por fila del archivo, con el motivo, el
   * contacto existente con el que chocó y las columnas originales, para corregirlas y reimportar.
   */
  async notImportedCsv(jobId: string): Promise<string> {
    const rows = await this.errorRepo.find({
      where: { jobId, severity: In(['error', 'info']) },
      order: { rowNumber: 'ASC', createdAt: 'ASC' },
    });
    const byRow = new Map<number, ImportError[]>();
    for (const r of rows) byRow.set(r.rowNumber, [...(byRow.get(r.rowNumber) ?? []), r]);
    // Columnas en el orden del archivo (jsonb no conserva el orden de las claves).
    const job = await this.jobRepo.findOneBy({ id: jobId });
    const columns: string[] = [...(job?.parsedHeaders ?? [])];
    for (const r of rows) for (const k of Object.keys(r.rowData ?? {})) if (!columns.includes(k)) columns.push(k);
    const cell = (v: unknown) => {
      const t = v === null || v === undefined ? '' : String(v);
      return /[",\r\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = [['Fila', 'Motivo', 'Valor', 'Contacto existente', 'ID del contacto existente', ...columns].map(cell).join(',')];
    for (const [rowNumber, items] of byRow) {
      const withExisting = items.find((i) => i.recordId);
      const raw = items.find((i) => i.rowData)?.rowData ?? {};
      lines.push([
        rowNumber,
        items.map((i) => i.message).join(' | '),
        items.map((i) => i.originalValue).filter(Boolean).join(' | '),
        withExisting?.suggestedValue ?? '',
        withExisting?.recordId ?? '',
        ...columns.map((c) => raw[c]),
      ].map(cell).join(','));
    }
    // BOM para que Excel abra bien las tildes.
    return '\uFEFF' + lines.join('\r\n');
  }

  /** Guarda filas del informe en lotes para no armar un INSERT gigante. */
  private async saveInBatches(rows: ImportError[]): Promise<void> {
    for (let i = 0; i < rows.length; i += 500) {
      await this.errorRepo.save(rows.slice(i, i + 500));
    }
  }

  private async failJob(job: ImportJob, message: string): Promise<void> {
    job.status = 'failed';
    job.errorMessage = message;
    job.completedAt = new Date();
    job.currentPhase = null;
    if (job.startedAt) job.durationMs = Date.now() - job.startedAt.getTime();
    await this.jobRepo.save(job);
  }

  /**
   * Huella de las columnas del archivo. Para contactos se mantiene igual que
   * siempre (así las plantillas existentes siguen valiendo); para otros tipos se
   * le antepone el tipo, de modo que un mapeo de empresas nunca se ofrezca a
   * contactos ni al revés.
   */
  private generateStructureHash(headers: string[], entity: ImportEntity = 'contacts'): string {
    const sorted = (entity === 'contacts' ? '' : `${entity}:`) + [...headers].sort().join('|');
    let hash = 0;
    for (let i = 0; i < sorted.length; i++) {
      const char = sorted.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return Math.abs(hash).toString(36);
  }
}
