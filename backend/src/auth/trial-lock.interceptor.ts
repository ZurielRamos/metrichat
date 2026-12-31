import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { isPlanPurchasePath, isTrialLocked } from './tenant-access.guard';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Rutas que se pueden usar con la prueba vencida: sesión, perfil y contraseña, invitaciones,
 * registro, notificaciones, solicitudes de borrado de datos y la compra de un plan.
 */
const ALLOWED_PREFIXES = ['/api/auth/', '/api/signup/', '/api/notifications', '/api/devices', '/api/data-deletion-requests', '/api/payments/'];
type MembershipLike = { role?: string; tenant?: { planStatus?: string | null; trialEndsAt?: Date | string | null } | null };

/** Todas las cuentas de la persona tienen la prueba vencida (y tiene al menos una). */
export function allMembershipsLocked(user: { isSuperAdmin?: boolean; tenantRoles?: MembershipLike[] } | undefined): boolean {
  if (!user || user.isSuperAdmin) return false;
  const roles = (user.tenantRoles ?? []).filter((tr) => tr?.tenant);
  // El soporte de plataforma no queda bloqueado por la prueba vencida de las cuentas.
  if (roles.some((tr) => tr.role === 'support')) return false;
  return roles.length > 0 && roles.every((tr) => isTrialLocked(tr.tenant));
}

/**
 * Modo solo lectura de la prueba vencida, para toda la API. Corre después de los guards (ya hay
 * `request.user`), así cubre también las rutas que identifican la cuenta por conversación, bandeja
 * o slug y no por `tenantId`. Si la persona tiene además una cuenta activa, decide
 * TenantAccessGuard por cuenta.
 */
@Injectable()
export class TrialLockInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest();
    const method = String(request.method ?? '').toUpperCase();
    const path = String(request.path ?? request.url ?? '');
    if (
      !SAFE_METHODS.has(method) &&
      !ALLOWED_PREFIXES.some((p) => path.startsWith(p)) &&
      !isPlanPurchasePath(path) &&
      allMembershipsLocked(request.user)
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'TRIAL_EXPIRED',
        message: 'Tu prueba o tu plan terminó. Elige un plan para seguir enviando y editando.',
      });
    }
    return next.handle();
  }
}
