import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantAccessGuard } from '../auth/tenant-access.guard';
import { TenantResourceService } from '../auth/tenant-resource.guard';
import { EtlService } from './etl.service';
import { CreateImportDto, ValidatePreviewDto, DeduplicatePreviewDto } from './dto/create-import.dto';
import type { ImportEntity } from './entities/import-job.entity';
import { AuthOnly, ReadAction, TenantResource, TenantResourceGuard } from '../auth/tenant-resource.guard';

/** Tipo de importación pedido por el cliente; cualquier valor desconocido es contactos. */
function toEntity(value?: string): ImportEntity {
  void value;
  return 'contacts';
}

@Controller('etl')
@UseGuards(JwtAuthGuard, TenantAccessGuard, TenantResourceGuard)
export class EtlController {
  constructor(
    private readonly etlService: EtlService,
    private readonly tenantResources: TenantResourceService,
  ) {}

  // ===========================
  // FILE PARSING
  // ===========================

  @Get('target-fields')

  @AuthOnly()
  getTargetFields() {
    return this.etlService.getTargetFields();
  }

  @Post('parse')

  @AuthOnly()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
    }),
  )
  parseFile(@UploadedFile() file: Express.Multer.File) {
    return this.etlService.parseFile(file);
  }

  /** Async parse: upload file, queue parsing, return job immediately */
  @Post('parse-async')
  @AuthOnly()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
    }),
  )
  parseFileAsync(@Req() req: any, @UploadedFile() file: Express.Multer.File, @Body() body: { tenantId?: string; entity?: string }) {
    // Multipart: el guard no ve el cuerpo, la cuenta se comprueba aquí.
    this.tenantResources.assertMember(req.user, body.tenantId, { write: true });
    return this.etlService.parseFileAsync(file, body.tenantId, toEntity(body.entity));
  }

  /** Get the current pending/parsing job for a tenant (for resuming) */
  @Get('active-job')
  getActiveJob(@Query('tenantId') tenantId: string, @Query('entity') entity?: string) {
    return this.etlService.getActiveJob(tenantId, toEntity(entity));
  }

  // ===========================
  // PREVIEWS
  // ===========================

  @Post('validate-preview')

  @ReadAction()
  validatePreview(@Body() body: ValidatePreviewDto) {
    return this.etlService.validatePreview(
      body.fileId,
      body.tenantId,
      body.mapping,
      body.transforms,
      body.validationRules,
      body.defaultCountryCode,
    );
  }

  @Post('deduplicate-preview')

  @ReadAction()
  deduplicatePreview(@Body() body: DeduplicatePreviewDto) {
    return this.etlService.deduplicatePreview(
      body.fileId,
      body.tenantId,
      body.mapping,
      body.transforms,
      body.matchFields,
      body.fuzzyMatch,
      body.fuzzyThreshold,
      body.defaultCountryCode,
    );
  }

  // ===========================
  // JOB EXECUTION
  // ===========================

  @Post('import')
  async createImport(@Body() body: CreateImportDto) {
    // For small files (< 50000 rows), execute synchronously
    // For larger files, queue for async processing with progress tracking
    const rowCount = this.etlService.getFileRowCount(body.fileId);

    if (rowCount <= 50000) {
      return this.etlService.executeSynchronous({
        tenantId: body.tenantId,
        fileId: body.fileId,
        mapping: body.mapping,
        transforms: body.transforms,
        matchFields: body.matchFields,
        deduplicateStrategy: body.deduplicateStrategy,
        overwriteFields: body.overwriteFields,
        fuzzyMatch: body.fuzzyMatch,
        fuzzyThreshold: body.fuzzyThreshold,
        validationRules: body.validationRules,
        templateName: body.templateName,
        headers: body.headers,
        defaultStatus: body.defaultStatus,
        defaultCountryCode: body.defaultCountryCode,
      });
    }

    return this.etlService.createImportJob({
      tenantId: body.tenantId,
      fileId: body.fileId,
      mapping: body.mapping,
      transforms: body.transforms,
      matchFields: body.matchFields,
      deduplicateStrategy: body.deduplicateStrategy,
      overwriteFields: body.overwriteFields,
      fuzzyMatch: body.fuzzyMatch,
      fuzzyThreshold: body.fuzzyThreshold,
      validationRules: body.validationRules,
      templateName: body.templateName,
      headers: body.headers,
      defaultStatus: body.defaultStatus,
      defaultCountryCode: body.defaultCountryCode,
    });
  }

  // ===========================
  // JOB MANAGEMENT
  // ===========================

  @Get('jobs/:id')

  @TenantResource('importJob')
  getJob(@Param('id') id: string) {
    return this.etlService.getJob(id);
  }

  @Get('jobs/:id/errors')

  @TenantResource('importJob')
  getJobErrors(
    @Param('id') id: string,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
    @Query('kind') kind?: string,
  ) {
    return this.etlService.getJobErrors(id, +page, +limit, kind === 'not-imported');
  }

  /** Filas del archivo que no se importaron (con el motivo y su contenido original), en CSV. */
  @Get('jobs/:id/not-imported.csv')
  @TenantResource('importJob')
  async downloadNotImported(@Param('id') id: string, @Res() res: Response) {
    const csv = await this.etlService.notImportedCsv(id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="filas-no-importadas-${id.slice(0, 8)}.csv"`);
    res.send(csv);
  }

  @Get('jobs')
  getJobHistory(
    @Query('tenantId') tenantId: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('entity') entity?: string,
  ) {
    return this.etlService.getJobHistory(tenantId, +page, +limit, toEntity(entity));
  }

  @Post('jobs/:id/cancel')

  @TenantResource('importJob')
  cancelJob(@Param('id') id: string) {
    return this.etlService.cancelJob(id);
  }

  // ===========================
  // TEMPLATES
  // ===========================

  @Get('templates')
  getTemplates(@Query('tenantId') tenantId?: string) {
    return this.etlService.getTemplates(tenantId);
  }

  @Post('templates/by-structure')

  @ReadAction()
  getTemplateByStructure(@Body() body: { tenantId: string; headers: string[]; entity?: string }) {
    return this.etlService.getTemplateByStructure(body.tenantId, body.headers, toEntity(body.entity));
  }

  @Post('templates')
  saveTemplate(@Body() body: { name: string; mapping: Record<string, string[]>; tenantId?: string; headers?: string[]; transforms?: Record<string, any> }) {
    return this.etlService.saveTemplate(body.name, body.mapping, body.tenantId, body.headers, body.transforms);
  }

  @Delete('templates/:id')

  @TenantResource('mappingTemplate')
  deleteTemplate(@Param('id') id: string) {
    return this.etlService.deleteTemplate(id);
  }
}
