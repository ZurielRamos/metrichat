import { hasPlatformAccess, type PlatformRole } from "./platform";
/**
 * Última cuenta (tenant o panel admin) usada por cada persona en este navegador.
 * Se consulta al iniciar sesión y al entrar a la raíz del sitio.
 */
const ADMIN = "__admin";
const keyFor = (userId: string) => `lastAccount:${userId}`;

interface AccountUser {
  id: string;
  isSuperAdmin?: boolean;
  platformRole?: PlatformRole | null;
  tenantRoles: Array<{ tenant: { slug: string } }>;
}

/** Guarda la cuenta de la ruta actual (`/<slug>/...` o `/admin/...`). Otras rutas no cambian nada. */
export function rememberAccountFromPath(user: AccountUser, pathname: string): void {
  const first = pathname.split("/")[1];
  let value: string | null = null;
  if (first === "admin") value = hasPlatformAccess(user) ? ADMIN : null;
  else if (first && user.tenantRoles.some((tr) => tr.tenant.slug === first)) value = first;
  if (!value) return;
  try {
    localStorage.setItem(keyFor(user.id), value);
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
}

/** Ruta de la última cuenta si la persona aún tiene acceso; si no, `fallback`. */
export function lastAccountPath(user: AccountUser, fallback: string): string {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(keyFor(user.id));
  } catch {
    /* sin almacenamiento */
  }
  if (saved === ADMIN && hasPlatformAccess(user)) return "/admin";
  if (saved && user.tenantRoles.some((tr) => tr.tenant.slug === saved)) return `/${saved}`;
  return fallback;
}
