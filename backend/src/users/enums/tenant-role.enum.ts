/**
 * Roles disponibles dentro de un tenant.
 *
 * Jerarquía (de mayor a menor privilegio):
 *   owner > admin > agent > viewer      (`support` es aparte, ver abajo)
 *
 * - owner:   Propietario de la cuenta. Gestión de billing, eliminar tenant, transferir propiedad.
 * - admin:   Gestión completa del tenant (canales, flujos, campañas, equipos, invitaciones).
 * - agent:   Operador del día a día. Envía mensajes, gestiona records asignados.
 * - viewer:  Solo lectura. Consulta métricas y datos sin modificar nada.
 * - support: Personal de la plataforma (rol de plataforma `platform_support`). Puede hacer cualquier
 *            acción operativa dentro del tenant, pero no comprar planes ni créditos, ni eliminar el
 *            tenant, ni tocar al propietario. No cuenta en el límite de usuarios, no lo asigna el
 *            tenant y sus acciones quedan auditadas.
 */
export enum TenantRole {
  OWNER = 'owner',
  ADMIN = 'admin',
  AGENT = 'agent',
  VIEWER = 'viewer',
  SUPPORT = 'support',
}
/**
 * Roles de administración del tenant que reciben avisos y se listan como administradores (owner + admin).
 * No incluye `support`: es personal externo a la cuenta.
 */
export const ADMIN_ROLES: TenantRole[] = [TenantRole.OWNER, TenantRole.ADMIN];
/**
 * Verifica si un rol tiene permisos de administración dentro del tenant (owner, admin y support).
 * Para acciones reservadas al propietario o de facturación, usar `canManageBilling`.
 */
export function isAdminRole(role: string | undefined | null): boolean {
  return role === TenantRole.OWNER || role === TenantRole.ADMIN || role === TenantRole.SUPPORT;
}
/** Personal de soporte de la plataforma (no es miembro propio de la cuenta). */
export function isSupportRole(role: string | undefined | null): boolean {
  return role === TenantRole.SUPPORT;
}
/** Comprar planes y créditos: solo propietario y administrador. `support` queda fuera. */
export function canManageBilling(role: string | undefined | null): boolean {
  return role === TenantRole.OWNER || role === TenantRole.ADMIN;
}
