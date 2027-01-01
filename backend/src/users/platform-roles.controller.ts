import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PlatformPermissionGuard, RequirePlatformPermission } from '../auth/platform-permission.guard';
import { PLATFORM_PERMISSIONS, PLATFORM_ROLES } from '../auth/platform-permissions';
import { AuditService } from '../audit/audit.service';
import { UsersService } from './users.service';

class SetPlatformRoleDto {
  /** Uno de PLATFORM_ROLES, o null para quitar el rol. */
  platformRole: string | null;
}

/** Gestión del equipo de plataforma. Solo quien tenga `platform.roles.manage`. */
@Controller('admin/platform-roles')
@UseGuards(JwtAuthGuard, PlatformPermissionGuard)
@RequirePlatformPermission('platform.roles.manage')
export class PlatformRolesController {
  constructor(
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    return {
      roles: PLATFORM_ROLES.map((role) => ({ role, permissions: PLATFORM_PERMISSIONS[role] })),
      team: await this.users.listPlatformTeam(),
    };
  }

  @Put(':userId')
  async set(@Param('userId', ParseUUIDPipe) userId: string, @Body() dto: SetPlatformRoleDto, @Req() req: any) {
    const before = await this.users.findOne(userId);
    const updated = await this.users.setPlatformRole(userId, dto?.platformRole ?? null);
    await this.audit.log({
      adminUserId: req.user.id,
      adminEmail: req.user.email,
      action: 'platform.role.set',
      targetType: 'user',
      targetId: userId,
      targetLabel: updated.email,
      metadata: {
        from: before.platformRole ?? (before.isSuperAdmin ? 'platform_owner' : null),
        to: updated.platformRole,
        // Cuentas de las que salió al entrar al equipo de la plataforma (reversible: status = 'removed').
        ...(updated.removedMemberships?.length ? { removedMemberships: updated.removedMemberships } : {}),
      },
    });
    return { id: updated.id, email: updated.email, platformRole: updated.platformRole };
  }
}
