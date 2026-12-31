import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ClientRecord } from '../../records/record.entity';
import { DeduplicateConfig } from '../entities/import-job.entity';
import { fullPhoneDigits, sqlFullPhone } from '../../common/phone.util';

export interface DeduplicateResult {
  newRecords: Record<string, unknown>[];
  duplicates: DuplicateMatch[];
  /** Filas que no se importan porque crearían un contacto repetido o son ambiguas. */
  rejected: RejectedRow[];
  summary: {
    total: number;
    new: number;
    duplicates: number;
    rejected: number;
  };
}

/** Fila que no se importa, con el motivo y, si aplica, el contacto con el que choca. */
export interface RejectedRow {
  record: Record<string, unknown>;
  rowNumber: number;
  reason: string;
  field: string | null;
  value: string | null;
  existing: ClientRecord | null;
}

/** Campos que siempre se revisan: nunca puede haber dos contactos con el mismo teléfono o email. */
export const ALWAYS_MATCH_FIELDS = ['phone', 'email'] as const;

const FIELD_LABELS: Record<string, string> = {
  phone: 'teléfono',
  email: 'email',
  documentNumber: 'documento',
  whatsappId: 'WhatsApp ID',
};

/** Nombre con el que se muestra un contacto existente en el informe. */
export function contactDisplayName(r: Pick<ClientRecord, 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone'>): string {
  return [r.firstName, r.lastName].filter(Boolean).join(' ').trim() || r.fullName || r.email || r.phone || 'Sin nombre';
}

/** Campos de coincidencia efectivos: teléfono y email siempre, más los que se elijan. */
export function effectiveMatchFields(matchFields?: string[] | null): string[] {
  return Array.from(new Set([...ALWAYS_MATCH_FIELDS, ...(matchFields ?? [])]));
}

export interface DuplicateMatch {
  incomingRecord: Record<string, unknown>;
  existingRecord: ClientRecord;
  matchedOn: string[];
  confidence: number;
  rowNumber: number;
}

const SYSTEM_COLUMNS = new Set([
  'id', 'firstName', 'lastName', 'fullName', 'documentType', 'documentNumber',
  'phone', 'whatsappId', 'countryCode', 'email', 'gender', 'birthDate',
  'city', 'region', 'status', 'channelSource', 'source', 'score',
  'optInWhatsapp', 'optInEmail', 'assignedTo',
  'lastContactAt', 'lastActivityAt', 'tags',
]);

const COLUMN_MAP: Record<string, string> = {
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

/**
 * Campos que identifican a un contacto y por los que se puede detectar un duplicado. Solo estos:
 * con un campo como Ciudad o Nombre, la actualización de duplicados (que actualiza todos los
 * contactos con ese valor) pisaría a muchos contactos distintos.
 */
export const IMPORT_MATCH_FIELDS = ['phone', 'email', 'documentNumber', 'whatsappId'] as const;

/** Rechaza campos de coincidencia que no identifican a un contacto. */
export function assertMatchFields(matchFields?: string[] | null): string[] {
  const fields = matchFields ?? [];
  const invalid = fields.filter((f) => !(IMPORT_MATCH_FIELDS as readonly string[]).includes(f));
  if (invalid.length > 0) {
    throw new BadRequestException(
      `No se pueden detectar duplicados por ${invalid.join(', ')}. Usa teléfono, email, documento o WhatsApp ID.`,
    );
  }
  return fields;
}

@Injectable()
export class DeduplicateProcessor {
  constructor(
    @InjectRepository(ClientRecord)
    private readonly recordRepo: Repository<ClientRecord>,
  ) {}

  /**
   * Clasifica cada fila en: nueva, coincide con un contacto existente (se actualiza según la
   * estrategia) o rechazada. Teléfono y email se revisan siempre. Reglas:
   *  1. Dentro del archivo, si dos filas comparten teléfono, email u otro campo de coincidencia,
   *     se queda la primera y la otra se rechaza.
   *  2. Contra la BD: si la fila coincide con dos contactos distintos (p. ej. el teléfono de uno y
   *     el email de otro), se rechaza; si el contacto está en Eliminados, se rechaza; si otra fila
   *     del archivo ya corresponde a ese contacto, se rechaza.
   * Así un import nunca crea un contacto con un teléfono o email que ya tenga otro.
   */
  async detectDuplicates(
    records: Record<string, unknown>[],
    config: DeduplicateConfig,
    tenantId: string,
    startRowOffset = 0,
    chunkSize = 2000,
    rowNumberOf?: (record: Record<string, unknown>, index: number) => number,
  ): Promise<DeduplicateResult> {
    const matchFields = effectiveMatchFields(config.matchFields);
    const rowOf = (record: Record<string, unknown>, index: number) =>
      rowNumberOf ? rowNumberOf(record, index) : index + startRowOffset + 1;

    // 1) Repetidas dentro del archivo.
    const rejected: RejectedRow[] = [];
    const firstRowByKey = new Map<string, number>();
    const candidates: { record: Record<string, unknown>; rowNumber: number }[] = [];
    records.forEach((record, index) => {
      const rowNumber = rowOf(record, index);
      const keys = matchFields
        .map((field) => ({ field, value: this.matchValue(record, field) }))
        .filter((k) => k.value);
      const repeated = keys.find((k) => firstRowByKey.has(`${k.field}:${k.value}`));
      if (repeated) {
        const firstRow = firstRowByKey.get(`${repeated.field}:${repeated.value}`)!;
        rejected.push({
          record,
          rowNumber,
          reason: `Repetida en el archivo: el mismo ${FIELD_LABELS[repeated.field] ?? repeated.field} que la fila ${firstRow}.`,
          field: repeated.field,
          value: this.displayValue(record, repeated.field),
          existing: null,
        });
        return;
      }
      keys.forEach((k) => firstRowByKey.set(`${k.field}:${k.value}`, rowNumber));
      candidates.push({ record, rowNumber });
    });

    // 2) Contra los contactos existentes.
    const newRecords: Record<string, unknown>[] = [];
    const duplicates: DuplicateMatch[] = [];
    const claimed = new Map<string, number>();
    for (let i = 0; i < candidates.length; i += chunkSize) {
      const chunk = candidates.slice(i, i + chunkSize);
      const index = await this.buildIndex(chunk.map((c) => c.record), matchFields, tenantId);
      for (const { record, rowNumber } of chunk) {
        const matches = new Map<string, { existing: ClientRecord; fields: string[] }>();
        for (const field of matchFields) {
          const value = this.matchValue(record, field);
          if (!value) continue;
          const existing = index.get(`${field}:${value}`);
          if (!existing) continue;
          const entry = matches.get(existing.id) ?? { existing, fields: [] };
          entry.fields.push(field);
          matches.set(existing.id, entry);
        }
        if (matches.size === 0) {
          newRecords.push(record);
          continue;
        }
        const found = [...matches.values()];
        if (found.length > 1) {
          rejected.push({
            record,
            rowNumber,
            reason: `Coincide con dos contactos distintos: ${found
              .map((m) => `${m.fields.map((f) => FIELD_LABELS[f] ?? f).join(' y ')} de «${contactDisplayName(m.existing)}»`)
              .join(', ')}. Revisa cuál es el correcto.`,
            field: found[0].fields[0],
            value: this.displayValue(record, found[0].fields[0]),
            existing: found[0].existing,
          });
          continue;
        }
        const { existing, fields } = found[0];
        if (existing.deletedAt) {
          rejected.push({
            record,
            rowNumber,
            reason: `Ya existe en Eliminados («${contactDisplayName(existing)}»). Restáuralo si quieres actualizarlo.`,
            field: fields[0],
            value: this.displayValue(record, fields[0]),
            existing,
          });
          continue;
        }
        const previousRow = claimed.get(existing.id);
        if (previousRow !== undefined) {
          rejected.push({
            record,
            rowNumber,
            reason: `La fila ${previousRow} del archivo ya corresponde a «${contactDisplayName(existing)}».`,
            field: fields[0],
            value: this.displayValue(record, fields[0]),
            existing,
          });
          continue;
        }
        claimed.set(existing.id, rowNumber);
        duplicates.push({ incomingRecord: record, existingRecord: existing, matchedOn: fields, confidence: 1.0, rowNumber });
      }
    }

    return {
      newRecords,
      duplicates,
      rejected,
      summary: { total: records.length, new: newRecords.length, duplicates: duplicates.length, rejected: rejected.length },
    };
  }

  /** Contactos existentes (incluidos los de Eliminados) que coinciden con los valores de un lote. */
  private async buildIndex(
    chunk: Record<string, unknown>[],
    matchFields: string[],
    tenantId: string,
  ): Promise<Map<string, ClientRecord>> {
    const index = new Map<string, ClientRecord>();
    for (const field of matchFields) {
      const values = Array.from(new Set(chunk.map((r) => this.matchValue(r, field)).filter(Boolean)));
      for (let b = 0; b < values.length; b += 500) {
        const existingRecords = await this.queryExisting(field, values.slice(b, b + 500), tenantId);
        // Primero los activos: si hay un activo y uno eliminado con el mismo valor, manda el activo.
        existingRecords.sort((x, y) => Number(!!x.deletedAt) - Number(!!y.deletedAt));
        for (const existing of existingRecords) {
          const existingVal = field === 'phone' ? fullPhoneDigits(existing) : this.getFieldValue(existing, field);
          if (!existingVal) continue;
          const key = `${field}:${existingVal.toLowerCase().trim()}`;
          if (!index.has(key)) index.set(key, existing);
        }
      }
    }
    return index;
  }

  /** Valor legible de un campo de la fila para el informe (el teléfono con su indicativo). */
  private displayValue(record: Record<string, unknown>, field: string): string | null {
    if (field === 'phone') {
      const phone = String(record.phone ?? '').trim();
      return phone ? `${String(record.countryCode ?? '').trim()} ${phone}`.trim() : null;
    }
    const v = record[field];
    return v === null || v === undefined || v === '' ? null : String(v);
  }

  /**
   * Query eficiente por campo: usa los índices compuestos (tenant_id, phone/email).
   */
  private async queryExisting(field: string, values: string[], tenantId: string): Promise<ClientRecord[]> {
    if (values.length === 0) return [];

    if (field === 'phone') {
      return this.recordRepo
        .createQueryBuilder('r')
        .where('r.tenant_id = :tenantId', { tenantId })
        .andWhere(`${sqlFullPhone('r')} IN (:...values)`, { values })
        .getMany();
    }

    if (field === 'email') {
      return this.recordRepo
        .createQueryBuilder('r')
        .where('r.tenant_id = :tenantId', { tenantId })
        .andWhere('LOWER(TRIM(r.email)) IN (:...values)', { values })
        .getMany();
    }

    if (SYSTEM_COLUMNS.has(field)) {
      const col = COLUMN_MAP[field] || field;
      return this.recordRepo
        .createQueryBuilder('r')
        .where('r.tenant_id = :tenantId', { tenantId })
        .andWhere(`LOWER(TRIM(r.${col})) IN (:...values)`, { values })
        .getMany();
    }

    // Custom JSONB field
    return this.recordRepo
      .createQueryBuilder('r')
      .where('r.tenant_id = :tenantId', { tenantId })
      .andWhere(`LOWER(TRIM(r.custom_data ->> :field)) IN (:...values)`, { field, values })
      .getMany();
  }

  private getFieldValue(record: ClientRecord, field: string): string {
    if (SYSTEM_COLUMNS.has(field)) {
      return String((record as any)[field] || '').trim();
    }
    return String(record.customData?.[field] || '').trim();
  }

  /**
   * Valor con el que se compara un campo del archivo contra los contactos existentes.
   * El teléfono se compara completo (indicativo + número, solo dígitos).
   */
  private matchValue(record: Record<string, unknown>, field: string): string {
    if (field === 'phone') {
      return fullPhoneDigits({ countryCode: record.countryCode as string, phone: record.phone as string });
    }
    const val = record[field];
    if (val === null || val === undefined || val === '') return '';
    return String(val).toLowerCase().trim();
  }

}
