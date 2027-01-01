export type PlatformRole = "platform_owner" | "platform_finance" | "platform_support" | "platform_viewer";

export type PlatformPermission =
  | "platform.roles.manage"
  | "finance.read"
  | "finance.write"
  | "finance.close"
  | "tenants.read"
  | "tenants.support"
  | "tenants.manage"
  | "settings.manage";

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  platform_owner: "Owner de plataforma",
  platform_finance: "Finanzas",
  platform_support: "Soporte",
  platform_viewer: "Solo lectura",
};

export const PLATFORM_ROLE_DESCRIPTIONS: Record<PlatformRole, string> = {
  platform_owner: "Acceso total, incluida la gestión de roles",
  platform_finance: "Registra y consulta movimientos financieros",
  platform_support: "Consulta cuentas y da soporte dentro de ellas",
  platform_viewer: "Solo consulta cuentas y reportes",
};

interface PlatformUser {
  isSuperAdmin?: boolean;
  platformRole?: PlatformRole | null;
  platformPermissions?: PlatformPermission[];
}

/** Tiene algún rol de plataforma (entra al panel admin). */
export function hasPlatformAccess(user: PlatformUser | null | undefined): boolean {
  return !!user && (!!user.isSuperAdmin || !!user.platformRole);
}

/** El servidor decide; esto solo oculta lo que no se podría usar. */
export function canPlatform(user: PlatformUser | null | undefined, permission: PlatformPermission): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return !!user.platformPermissions?.includes(permission);
}

/** Nombre legible de cada permiso de plataforma (para «Mi perfil»). */
export const PLATFORM_PERMISSION_LABELS: Record<PlatformPermission, string> = {
  "platform.roles.manage": "Gestionar el equipo de la plataforma y sus roles",
  "finance.read": "Consultar la contabilidad",
  "finance.write": "Registrar movimientos contables",
  "finance.close": "Cerrar períodos y configurar cuentas contables",
  "tenants.read": "Consultar las cuentas de clientes",
  "tenants.support": "Entrar a las cuentas de clientes como soporte",
  "tenants.manage": "Crear y administrar cuentas de clientes",
  "settings.manage": "Configurar planes, créditos, consumos y proveedores",
};

/**
 * Permisos de cada rol. Copia de `PLATFORM_PERMISSIONS` del backend (auth/platform-permissions.ts):
 * si cambia allá, hay que cambiarla aquí. El servidor es quien decide; esto solo lo explica.
 */
export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly PlatformPermission[]> = {
  platform_owner: ["platform.roles.manage", "finance.read", "finance.write", "finance.close", "tenants.read", "tenants.support", "tenants.manage", "settings.manage"],
  platform_finance: ["finance.read", "finance.write", "tenants.read"],
  platform_support: ["tenants.read", "tenants.support"],
  platform_viewer: ["finance.read", "tenants.read"],
};

/** Permisos críticos: exigen la verificación en dos pasos incluso dentro del plazo para configurarla. */
export const PLATFORM_STEP_UP_PERMISSIONS: readonly PlatformPermission[] = ["platform.roles.manage", "finance.close", "tenants.support"];
