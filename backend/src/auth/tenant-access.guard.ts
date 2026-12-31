import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { TenantRole } from '../users/enums/tenant-role.enum';
import { noTenantAccess } from './two-factor/two-factor-errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Una prueba gratis vencida: el estado ya cambió a 'expired', o sigue 'trial' pero su fecha de
 * fin pasó (el cron aún no la procesó). Se evalúa por fecha para que el bloqueo no dependa del cron.
 */
export function isTrialLocked(
  tenant: { planStatus?: string | null; trialEndsAt?: Date | string | null } | null | undefined,
): boolean {
  if (!tenant) return false;
  if (tenant.planStatus === 'expired') return true;
  if (tenant.planStatus === 'trial' && tenant.trialEndsAt) {
    return new Date(tenant.trialEndsAt).getTime() < Date.now();
  }
  return false;
}

/** Con la prueba o el plan vencido se puede comprar un plan (pago y confirmación del pago). */
export function isPlanPurchasePath(path: string): boolean {
  return /^\/api\/tenants\/[^/]+\/subscription\/(checkout|verify|verify-renewal)$/.test(path.split('?')[0]);
}

/**
 * Guard que verifica que el usuario tiene acceso al tenant solicitado.
 * Busca el tenantId en params.tenantId, params.id, query.tenantId, o body.tenantId.
 * SuperAdmins tienen acceso a todos los tenants.
 * Una cuenta con la prueba gratis vencida queda en solo lectura: se rechazan las escrituras.
 * Usar DESPUÉS de JwtAuthGuard.
 */
@Injectable()
export class TenantAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // SuperAdmin puede acceder a cualquier tenant
    if (user?.isSuperAdmin) {
      return true;
    }

    // Determinar el tenantId del request
    const tenantId =
      request.params?.tenantId ||
      request.query?.tenantId ||
      request.body?.tenantId;

    if (!tenantId) {
      // Si no hay tenantId en la request, permitir (endpoints globales)
      return true;
    }

    request.auditTenantId = tenantId;
    // Verificar que el usuario pertenezca a este tenant y que el tenant no esté eliminado
    const membership = user?.tenantRoles?.find(
      (tr: any) => tr.tenantId === tenantId,
    );

    if (!membership || !membership.tenant) {
      throw noTenantAccess(user);
    }

    // El soporte de plataforma trabaja también en cuentas con la prueba vencida (para ayudar a resolverlo).
    if (
      membership.role !== TenantRole.SUPPORT &&
      !SAFE_METHODS.has(String(request.method).toUpperCase()) &&
      !isPlanPurchasePath(String(request.path ?? request.url ?? '')) &&
      isTrialLocked(membership.tenant)
    ) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'TRIAL_EXPIRED',
        message: 'Tu prueba o tu plan terminó. Elige un plan para seguir enviando y editando.',
      });
    }

    return true;
  }
}
