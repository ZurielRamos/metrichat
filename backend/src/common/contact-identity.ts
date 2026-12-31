import { ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { fullPhoneDigits, sqlFullPhone } from './phone.util';

/**
 * Identidad única de un contacto dentro de una cuenta: nunca puede haber dos contactos con el
 * mismo teléfono completo (indicativo + número) ni con el mismo email (sin distinguir mayúsculas
 * ni espacios). La base de datos lo garantiza con `uq_clients_tenant_phone` y
 * `uq_clients_tenant_email`; estas ayudas lo revisan antes para responder con un mensaje claro.
 */

export const PHONE_UNIQUE_INDEX = 'uq_clients_tenant_phone';
export const EMAIL_UNIQUE_INDEX = 'uq_clients_tenant_email';

/** Expresión SQL con la que se compara el email (la misma del índice único). */
export const sqlEmailKey = (alias: string) => `LOWER(BTRIM(${alias}.email))`;

/** Email normalizado para comparar; vacío si no hay email. */
export const emailKey = (email?: string | null) => (email ?? '').trim().toLowerCase();

/** Email tal como se guarda: sin espacios alrededor, o null si viene vacío. */
export const cleanEmail = (email?: string | null) => {
  const v = (email ?? '').trim();
  return v ? v : null;
};

/** Error de la BD por teléfono o email repetido. */
export function isIdentityViolation(err: any): boolean {
  return err?.code === '23505' && [PHONE_UNIQUE_INDEX, EMAIL_UNIQUE_INDEX].includes(err?.constraint);
}

export interface IdentityConflict {
  field: 'phone' | 'email';
  existing: { id: string; name: string; deleted: boolean };
}

type Row = { id: string; first_name: string | null; last_name: string | null; full_name: string | null; email: string | null; phone: string | null; deleted_at: Date | null };

const displayName = (r: Row) =>
  [r.first_name, r.last_name].filter(Boolean).join(' ').trim() || r.full_name || r.email || r.phone || 'Sin nombre';

/**
 * Busca otro contacto de la cuenta que ya tenga este teléfono o este email (incluidos los que
 * están en Eliminados). `excludeId` es el contacto que se está editando.
 */
export async function findIdentityConflict(
  manager: EntityManager,
  tenantId: string,
  data: { phone?: string | null; countryCode?: string | null; email?: string | null },
  excludeId?: string | null,
): Promise<IdentityConflict | null> {
  const cols = 'id, first_name, last_name, full_name, email, phone, deleted_at';
  const full = data.phone ? fullPhoneDigits({ phone: data.phone, countryCode: data.countryCode ?? null }) : '';
  if (full) {
    const rows: Row[] = await manager.query(
      `SELECT ${cols} FROM clients c WHERE c.tenant_id = $1 AND c.phone IS NOT NULL AND c.phone <> '' AND ${sqlFullPhone('c')} = $2 AND ($3::uuid IS NULL OR c.id <> $3::uuid) LIMIT 1`,
      [tenantId, full, excludeId ?? null],
    );
    if (rows[0]) return { field: 'phone', existing: { id: rows[0].id, name: displayName(rows[0]), deleted: !!rows[0].deleted_at } };
  }
  const key = emailKey(data.email);
  if (key) {
    const rows: Row[] = await manager.query(
      `SELECT ${cols} FROM clients c WHERE c.tenant_id = $1 AND ${sqlEmailKey('c')} = $2 AND ($3::uuid IS NULL OR c.id <> $3::uuid) LIMIT 1`,
      [tenantId, key, excludeId ?? null],
    );
    if (rows[0]) return { field: 'email', existing: { id: rows[0].id, name: displayName(rows[0]), deleted: !!rows[0].deleted_at } };
  }
  return null;
}

/** Respuesta 409 con el contacto con el que choca (el front muestra el enlace). */
export function identityConflictException(c: IdentityConflict): ConflictException {
  const what = c.field === 'phone' ? 'este teléfono' : 'este email';
  return new ConflictException({
    message: c.existing.deleted
      ? `Ya existe un contacto con ${what} en Eliminados («${c.existing.name}»). Restáuralo en lugar de crear otro.`
      : `Ya existe un contacto con ${what}: «${c.existing.name}».`,
    code: c.field === 'phone' ? 'DUPLICATE_PHONE' : 'DUPLICATE_EMAIL',
    field: c.field,
    existingId: c.existing.id,
    existingName: c.existing.name,
    existingDeleted: c.existing.deleted,
  });
}

/** Revisa y, si hay otro contacto con el mismo teléfono o email, lanza el 409. */
export async function assertUniqueIdentity(
  manager: EntityManager,
  tenantId: string,
  data: { phone?: string | null; countryCode?: string | null; email?: string | null },
  excludeId?: string | null,
): Promise<void> {
  const conflict = await findIdentityConflict(manager, tenantId, data, excludeId);
  if (conflict) throw identityConflictException(conflict);
}

/** Id del contacto que tiene este email (sin distinguir mayúsculas ni espacios), o null. */
export async function findIdByEmail(manager: EntityManager, tenantId: string, email?: string | null): Promise<string | null> {
  const key = emailKey(email);
  if (!key) return null;
  const rows: { id: string }[] = await manager.query(
    `SELECT id FROM clients c WHERE c.tenant_id = $1 AND ${sqlEmailKey('c')} = $2 ORDER BY (c.deleted_at IS NULL) DESC LIMIT 1`,
    [tenantId, key],
  );
  return rows[0]?.id ?? null;
}
