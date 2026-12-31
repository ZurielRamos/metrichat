import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ClientRecord } from '../../records/record.entity';
import { DuplicateMatch, contactDisplayName } from './deduplicate.processor';
import { DeduplicateStrategy } from '../entities/import-job.entity';
import { fullPhoneDigits } from '../../common/phone.util';
import { emailKey } from '../../common/contact-identity';

export interface LoadResult {
  created: number;
  updated: number;
  skipped: number;
  errors: { rowNumber: number; message: string }[];
  /** Filas que no se guardaron, con el motivo (para el informe descargable). */
  notLoaded: NotLoadedRow[];
}

export interface NotLoadedRow {
  record: Record<string, unknown>;
  rowNumber: number;
  reason: string;
  field: string | null;
  value: string | null;
  existing: ClientRecord | null;
}

@Injectable()
export class LoadProcessor {
  // System field keys that map to actual columns
  private readonly SYSTEM_COLUMNS = new Set([
    'id', 'firstName', 'lastName', 'fullName', 'documentType', 'documentNumber',
    'phone', 'whatsappId', 'countryCode', 'email', 'gender', 'birthDate',
    'city', 'region', 'status', 'channelSource', 'source', 'score',
    'optInWhatsapp', 'optInEmail', 'assignedTo',
    'lastContactAt', 'lastActivityAt', 'tags',
  ]);

  constructor(
    @InjectRepository(ClientRecord)
    private readonly recordRepo: Repository<ClientRecord>,
  ) {}

  /**
   * Carga registros nuevos en la base de datos.
   * Usa insertación batch directa para máximo rendimiento.
   */
  async loadNewRecords(
    records: Record<string, unknown>[],
    tenantId: string,
    defaultStatus?: string,
    chunkSize = 1000,
    rowNumberOf: (record: Record<string, unknown>, index: number) => number = (_r, index) => index + 1,
  ): Promise<LoadResult> {
    const result: LoadResult = { created: 0, updated: 0, skipped: 0, errors: [], notLoaded: [] };
    // Si la BD rechaza una fila por el índice único de teléfono (otro contacto se creó con ese
    // número mientras tanto), queda en el informe en vez de perderse en silencio.
    const phoneTaken = (record: Record<string, unknown>, index: number) =>
      result.notLoaded.push({
        record,
        rowNumber: rowNumberOf(record, index),
        reason: 'El teléfono o el email ya es de otro contacto.',
        field: record.phone ? 'phone' : 'email',
        value: record.phone ? `${String(record.countryCode ?? '')} ${String(record.phone ?? '')}`.trim() : String(record.email ?? ''),
        existing: null,
      });

    for (let i = 0; i < records.length; i += chunkSize) {
      const chunk = records.slice(i, i + chunkSize);
      const entities = chunk.map((record) => this.buildEntity(record, tenantId, defaultStatus));

      try {
        // INSERT ... ON CONFLICT DO NOTHING sobre los índices únicos parciales
        // (uq_clients_tenant_phone / uq_clients_tenant_email). Esto hace el LOAD
        // idempotente: si el job se re-ejecuta (BullMQ stalled/redespacho) o el
        // archivo contiene un contacto ya existente, la fila se ignora en vez de
        // duplicarse. `orIgnore()` genera ON CONFLICT DO NOTHING, que además es
        // seguro ante colisiones dentro del mismo batch.
        const insertResult = await this.recordRepo
          .createQueryBuilder()
          .insert()
          .into(ClientRecord)
          .values(entities)
          .orIgnore()
          .returning(['id', 'phone', 'country_code', 'email'])
          .execute();
        // RETURNING solo trae las filas insertadas; las ignoradas por teléfono o email repetido no.
        const rows: { phone: string | null; country_code: string | null; email: string | null }[] = Array.isArray(insertResult.raw) ? insertResult.raw : [];
        const insertedPhones = new Set(rows.map((r) => fullPhoneDigits({ phone: r.phone, countryCode: r.country_code })).filter(Boolean));
        const insertedEmails = new Set(rows.map((r) => emailKey(r.email)).filter(Boolean));
        result.created += rows.length;
        result.skipped += entities.length - rows.length;
        if (rows.length < entities.length) {
          chunk.forEach((record, j) => {
            const full = fullPhoneDigits({ phone: record.phone as string, countryCode: record.countryCode as string });
            const mail = emailKey(record.email as string);
            const inserted = full ? insertedPhones.has(full) : mail ? insertedEmails.has(mail) : true;
            if (!inserted) phoneTaken(record, i + j);
          });
        }
      } catch (error: any) {
        // Fallback: inserción individual, también ignorando conflictos
        for (let j = 0; j < entities.length; j++) {
          try {
            const one = await this.recordRepo
              .createQueryBuilder()
              .insert()
              .into(ClientRecord)
              .values(entities[j])
              .orIgnore()
              .execute();
            const ok = Array.isArray(one.identifiers)
              ? one.identifiers.filter((id) => id != null).length
              : 1;
            if (ok > 0) result.created++;
            else {
              result.skipped++;
              phoneTaken(chunk[j], i + j);
            }
          } catch (innerError: any) {
            result.errors.push({
              rowNumber: rowNumberOf(chunk[j], i + j),
              message: innerError.message || 'Error al insertar registro',
            });
          }
        }
      }
    }

    return result;
  }

  /**
   * Actualiza registros existentes basándose en los duplicados resueltos.
   * Actualiza solo el contacto con el que coincidió cada fila (por su id).
   */
  async loadDuplicateUpdates(
    duplicates: DuplicateMatch[],
    strategy: DeduplicateStrategy,
    overwriteFields?: string[],
    chunkSize = 200,
  ): Promise<LoadResult> {
    const result: LoadResult = { created: 0, updated: 0, skipped: 0, errors: [], notLoaded: [] };
    const notLoaded = (dup: DuplicateMatch, reason: string) =>
      result.notLoaded.push({
        record: dup.incomingRecord,
        rowNumber: dup.rowNumber,
        reason,
        field: dup.matchedOn[0] ?? null,
        value: dup.matchedOn[0] === 'phone'
          ? `${String(dup.incomingRecord.countryCode ?? '')} ${String(dup.incomingRecord.phone ?? '')}`.trim()
          : dup.matchedOn[0] ? String(dup.incomingRecord[dup.matchedOn[0]] ?? '') : null,
        existing: dup.existingRecord,
      });

    if (strategy === 'keep_existing') {
      result.skipped = duplicates.length;
      for (const dup of duplicates) {
        notLoaded(dup, `Ya existe («${contactDisplayName(dup.existingRecord)}») y elegiste no modificar los contactos existentes.`);
      }
      return result;
    }

    // Cada contacto existente llega una sola vez (la deduplicación rechaza las filas que apuntan
    // a un contacto ya usado por otra fila), y se actualiza solo ese contacto, por su id.
    for (let i = 0; i < duplicates.length; i += chunkSize) {
      const chunk = duplicates.slice(i, i + chunkSize);

      for (const dup of chunk) {
        try {
          // Build SET clause based on strategy
          const setClauses: string[] = [];
          const params: any[] = [];
          let paramIdx = 1;

          for (const [key, val] of Object.entries(dup.incomingRecord)) {
            if (key === 'id' || key === 'tenantId') continue;
            // La asignación de agente solo se cambia manualmente o al responder; nunca por importación.
            if (key === 'assignedTo') continue;
            if (val === null || val === undefined || val === '') continue;
            // El indicativo viaja con el teléfono: sin teléfono en el archivo no se toca.
            if (key === 'countryCode' && !dup.incomingRecord.phone) continue;
            // For overwrite_selected, only update specified fields (el indicativo sigue al teléfono)
            const selectedKey = key === 'countryCode' ? 'phone' : key;
            if (strategy === 'overwrite_selected' && overwriteFields && !overwriteFields.includes(selectedKey)) continue;
            if (!this.SYSTEM_COLUMNS.has(key)) continue; // Custom data handled separately
            const col = this.getColumnName(key);
            if (!col) continue;
            if (strategy === 'merge_non_empty') {
              // Only update if existing value is empty. Teléfono e indicativo se completan juntos:
              // el indicativo solo se escribe si el contacto no tenía teléfono.
              const emptyCol = key === 'countryCode' ? 'phone' : col;
              setClauses.push(`${col} = CASE WHEN (${emptyCol} IS NULL OR ${emptyCol} = '') THEN $${paramIdx} ELSE ${col} END`);
            } else {
              // overwrite or overwrite_selected: always update
              setClauses.push(`${col} = $${paramIdx}`);
            }
            params.push(val);
            paramIdx++;
          }

          if (setClauses.length === 0) {
            result.skipped++;
            notLoaded(dup, `Ya existe («${contactDisplayName(dup.existingRecord)}») y la fila no trae datos para actualizarlo.`);
            continue;
          }

          params.push(dup.existingRecord.tenantId, dup.existingRecord.id);
          const query = `UPDATE clients SET ${setClauses.join(', ')}, updated_at = NOW() WHERE tenant_id = $${paramIdx} AND id = $${paramIdx + 1}`;
          const updateResult = await this.recordRepo.query(query, params);
          const affected = updateResult[1] || 0;
          result.updated += affected;
        } catch (error: any) {
          result.errors.push({
            rowNumber: dup.rowNumber,
            message: error.message || 'Error al actualizar registro duplicado',
          });
        }
      }
    }

    return result;
  }

  private getColumnName(field: string): string | null {
    const map: Record<string, string> = {
      firstName: 'first_name',
      lastName: 'last_name',
      fullName: 'full_name',
      documentType: 'document_type',
      documentNumber: 'document_number',
      phone: 'phone',
      whatsappId: 'whatsapp_id',
      countryCode: 'country_code',
      email: 'email',
      gender: 'gender',
      birthDate: 'birth_date',
      city: 'city',
      region: 'region',
      status: 'status',
      channelSource: 'channel_source',
      source: 'source',
      score: 'score',
      optInWhatsapp: 'opt_in_whatsapp',
      optInEmail: 'opt_in_email',
      assignedTo: 'assigned_to',
      lastContactAt: 'last_contact_at',
      lastActivityAt: 'last_activity_at',
    };
    return map[field] || null;
  }

  private buildEntity(
    record: Record<string, unknown>,
    tenantId: string,
    defaultStatus?: string,
  ): ClientRecord {
    const systemData: Partial<ClientRecord> = {};
    const customData: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(record)) {
      if (this.SYSTEM_COLUMNS.has(key)) {
        (systemData as any)[key] = value;
      } else {
        customData[key] = value;
      }
    }

    return this.recordRepo.create({
      ...systemData,
      tenantId,
      // Si el archivo trae estado por fila se respeta; si no, se usa el elegido en el mapper
      status: systemData.status || defaultStatus || undefined,
      channelSource: systemData.channelSource || 'import',
      customData: Object.keys(customData).length > 0 ? customData : null,
    } as Partial<ClientRecord>);
  }
}
