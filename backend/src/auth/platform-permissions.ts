/**
 * Roles y permisos de PLATAFORMA (el equipo de la empresa que opera Metrichat).
 * Son independientes de los roles dentro de un tenant (`TenantRole`).
 */
export enum PlatformRole {
  OWNER = 'platform_owner',
  FINANCE = 'platform_finance',
  SUPPORT = 'platform_support',
  VIEWER = 'platform_viewer',
}

export const PLATFORM_ROLES: PlatformRole[] = Object.values(PlatformRole);

export type PlatformPermission =
  | 'platform.roles.manage'
  | 'finance.read'
  | 'finance.write'
  | 'finance.close'
  | 'tenants.read'
  | 'tenants.support'
  | 'tenants.manage'
  | 'settings.manage';

export const PLATFORM_PERMISSIONS: Record<PlatformRole, readonly PlatformPermission[]> = {
  [PlatformRole.OWNER]: [
    'platform.roles.manage',
    'finance.read',
    'finance.write',
    'finance.close',
    'tenants.read',
    'tenants.support',
    'tenants.manage',
    'settings.manage',
  ],
  [PlatformRole.FINANCE]: ['finance.read', 'finance.write', 'tenants.read'],
  [PlatformRole.SUPPORT]: ['tenants.read', 'tenants.support'],
  [PlatformRole.VIEWER]: ['finance.read', 'tenants.read'],
};

export function isPlatformRole(value: unknown): value is PlatformRole {
  return typeof value === 'string' && (PLATFORM_ROLES as string[]).includes(value);
}

/**
 * Rol de plataforma efectivo. `isSuperAdmin` (legado) equivale a `platform_owner`
 * mientras existan rutas que aún lo usan.
 */
export function resolvePlatformRole(user: { isSuperAdmin?: boolean; platformRole?: string | null } | null | undefined): PlatformRole | null {
  if (!user) return null;
  if (user.isSuperAdmin) return PlatformRole.OWNER;
  return isPlatformRole(user.platformRole) ? user.platformRole : null;
}

export function platformPermissionsFor(role: PlatformRole | null): PlatformPermission[] {
  return role ? [...PLATFORM_PERMISSIONS[role]] : [];
}

/**
 * Permisos que exigen la verificación en dos pasos aunque la persona esté dentro del plazo de gracia
 * para configurarla (verificación reforzada): gestionar roles y la verificación de otros, cerrar
 * períodos y las cuentas contables, y entrar a todas las cuentas de clientes como soporte.
 */
export const STEP_UP_PERMISSIONS: readonly PlatformPermission[] = ['platform.roles.manage', 'finance.close', 'tenants.support'];

type PlatformUser = { isSuperAdmin?: boolean; platformRole?: string | null; twoFactorGrace?: boolean } | null | undefined;

export function hasPlatformPermission(user: PlatformUser, permission: PlatformPermission): boolean {
  const role = resolvePlatformRole(user);
  if (!role || !PLATFORM_PERMISSIONS[role].includes(permission)) return false;
  return !(user?.twoFactorGrace && STEP_UP_PERMISSIONS.includes(permission));
}

/** Es una acción que solo falla porque la persona aún no configuró la verificación en dos pasos. */
export function blockedByTwoFactorGrace(user: PlatformUser, permission: PlatformPermission): boolean {
  const role = resolvePlatformRole(user);
  return !!user?.twoFactorGrace && !!role && PLATFORM_PERMISSIONS[role].includes(permission) && STEP_UP_PERMISSIONS.includes(permission);
}

/** Campos de plataforma que se exponen al cliente junto al usuario. */
export function platformClaims(user: { isSuperAdmin?: boolean; platformRole?: string | null; twoFactorGrace?: boolean }) {
  const platformRole = resolvePlatformRole(user);
  const all = platformPermissionsFor(platformRole);
  return { platformRole, platformPermissions: user.twoFactorGrace ? all.filter((p) => !STEP_UP_PERMISSIONS.includes(p)) : all };
}

/**
 * Autor real de un mensaje o nota. El cliente envía `senderId`, pero si quien escribe es personal de
 * la plataforma se usa siempre su propio id: así no puede enviar a nombre de otra persona y el
 * mensaje queda atribuido a quien realmente lo hizo.
 */
export function effectiveSenderId(
  user: { id?: string; isSuperAdmin?: boolean; platformRole?: string | null } | null | undefined,
  requested: string | undefined,
): string | undefined {
  if (resolvePlatformRole(user) && user?.id) return user.id;
  return requested;
}
