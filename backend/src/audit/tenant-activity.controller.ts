import { Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantAccessGuard } from '../auth/tenant-access.guard';
import { hasPlatformPermission } from '../auth/platform-permissions';
import { canManageBilling } from '../users/enums/tenant-role.enum';
import { TenantAuditService } from './tenant-audit.service';

/**
 * Actividad de una cuenta (auditoría). La ven el propietario y los administradores de la cuenta, para
 * saber qué hizo el soporte de la plataforma, y el personal de plataforma con acceso a cuentas.
 */
@Controller('tenants/:tenantId/activity')
@UseGuards(JwtAuthGuard, TenantAccessGuard)
export class TenantActivityController {
  constructor(private readonly audit: TenantAuditService) {}

  @Get()
  find(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Query('platformOnly') platformOnly: string | undefined,
    @Query('limit') limit: string | undefined,
    @Query('offset') offset: string | undefined,
    @Req() req: any,
  ) {
    const membership = req.user?.tenantRoles?.find((tr: any) => tr.tenantId === tenantId);
    const allowed =
      req.user?.isSuperAdmin ||
      hasPlatformPermission(req.user, 'tenants.read') ||
      (membership && canManageBilling(membership.role));
    if (!allowed) throw new ForbiddenException('Solo el propietario o un administrador puede ver la actividad');
    return this.audit.find(tenantId, {
      viaPlatform: platformOnly === 'true' ? true : undefined,
      limit: limit ? parseInt(limit, 10) || undefined : undefined,
      offset: offset ? parseInt(offset, 10) || undefined : undefined,
    });
  }
}
