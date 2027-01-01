import { BadRequestException, ConflictException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { resolvePlatformRole } from '../auth/platform-permissions';

/**
 * Regla: el equipo de la plataforma no pertenece a ninguna cuenta. Entra a todas como soporte (con
 * membresías virtuales que no existen en `user_tenants`), así que nunca puede tener una membresía
 * activa ni pendiente. Se revisa en cada alta/invitación para dar un mensaje claro, y la base de
 * datos lo garantiza con el trigger `trg_user_tenants_no_platform`.
 */

export const PLATFORM_MEMBERSHIP_MARKER = 'platform_user_membership';

export const platformMemberConflict = () =>
  new ConflictException({
    code: 'PLATFORM_USER',
    message: 'Esta persona es parte del equipo de la plataforma: entra a las cuentas como soporte y no puede ser miembro de una.',
  });

/** ¿Este error viene del trigger que impide membresías del equipo de la plataforma? */
export function isPlatformMembershipViolation(err: any): boolean {
  return String(err?.message ?? '').includes(PLATFORM_MEMBERSHIP_MARKER);
}

export function isPlatformUser(user: { isSuperAdmin?: boolean | null; platformRole?: string | null } | null | undefined): boolean {
  return !!resolvePlatformRole({ isSuperAdmin: !!user?.isSuperAdmin, platformRole: user?.platformRole ?? null });
}

/** Lanza el 409 si el usuario es del equipo de la plataforma. */
export function assertCanBeMember(user: { isSuperAdmin?: boolean | null; platformRole?: string | null } | null | undefined): void {
  if (isPlatformUser(user)) throw platformMemberConflict();
}

export interface RemovedMembership {
  tenantId: string;
  tenantName: string;
  role: string;
  status: string;
}

/**
 * Retira (status = 'removed', reversible) las membresías activas o pendientes de alguien que pasa a
 * ser del equipo de la plataforma. Si es el único propietario activo de una cuenta no se hace nada:
 * esa cuenta quedaría sin dueño.
 */
export async function retireMembershipsForPlatform(manager: EntityManager, userId: string): Promise<RemovedMembership[]> {
  const rows: { id: string; tenant_id: string; tenant_name: string; role: string; status: string; other_owners: number }[] = await manager.query(
    `SELECT ut.id, ut.tenant_id, t.name AS tenant_name, ut.role, ut.status,
            (SELECT COUNT(*)::int FROM user_tenants o
              WHERE o.tenant_id = ut.tenant_id AND o.user_id <> ut.user_id AND o.role = 'owner' AND o.status = 'active') AS other_owners
       FROM user_tenants ut JOIN tenants t ON t.id = ut.tenant_id
      WHERE ut.user_id = $1 AND ut.status IN ('active', 'pending')`,
    [userId],
  );
  const soleOwner = rows.filter((r) => r.role === 'owner' && r.status === 'active' && r.other_owners === 0);
  if (soleOwner.length > 0) {
    throw new BadRequestException(
      `Es el único propietario de ${soleOwner.map((r) => `«${r.tenant_name}»`).join(', ')}. Asigna otro propietario en esa cuenta antes de darle un rol de plataforma.`,
    );
  }
  if (rows.length > 0) {
    await manager.query(`UPDATE user_tenants SET status = 'removed' WHERE id = ANY($1::uuid[])`, [rows.map((r) => r.id)]);
  }
  return rows.map((r) => ({ tenantId: r.tenant_id, tenantName: r.tenant_name, role: r.role, status: r.status }));
}

/**
 * Trigger de la BD: rechaza una membresía activa o pendiente de un usuario de la plataforma, venga
 * de donde venga. Idempotente; no revisa las filas que ya existen (eso lo hace la migración 021).
 */
export async function installPlatformMembershipTrigger(db: DataSource | EntityManager): Promise<void> {
  await db.query(`
    CREATE OR REPLACE FUNCTION fn_user_tenants_no_platform() RETURNS trigger AS $$
    BEGIN
      IF NEW.status IN ('active', 'pending') AND EXISTS (
        SELECT 1 FROM users u WHERE u.id = NEW.user_id AND (u.platform_role IS NOT NULL OR u.is_super_admin = true)
      ) THEN
        RAISE EXCEPTION '${PLATFORM_MEMBERSHIP_MARKER}: el equipo de la plataforma no pertenece a cuentas' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await db.query(`DROP TRIGGER IF EXISTS trg_user_tenants_no_platform ON user_tenants`);
  await db.query(`
    CREATE TRIGGER trg_user_tenants_no_platform
    BEFORE INSERT OR UPDATE OF status, user_id ON user_tenants
    FOR EACH ROW EXECUTE FUNCTION fn_user_tenants_no_platform()
  `);
}
