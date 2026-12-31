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
