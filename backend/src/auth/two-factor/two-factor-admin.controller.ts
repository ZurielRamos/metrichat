import { Controller, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { JwtAuthGuard } from '../jwt-auth.guard';
import { PlatformPermissionGuard, RequirePlatformPermission } from '../platform-permission.guard';
import { TwoFactorService } from './two-factor.service';

/** Reinicio de la verificación de otra persona (perdió sus dispositivos y códigos). */
@Controller('admin/platform-roles')
@UseGuards(JwtAuthGuard, PlatformPermissionGuard)
@RequirePlatformPermission('platform.roles.manage')
export class TwoFactorAdminController {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly audit: AuditService,
  ) {}

  @Post(':userId/reset-2fa')
  @HttpCode(200)
  async reset(@Param('userId', ParseUUIDPipe) userId: string, @Req() req: any) {
    const out = await this.twoFactor.reset(userId, { id: req.user.id, email: req.user.email, name: req.user.name });
    await this.audit.log({ adminUserId: req.user.id, adminEmail: req.user.email, action: 'auth.2fa.reset', targetType: 'user', targetId: userId, targetLabel: out.email, metadata: { wasEnabled: out.wasEnabled } });
    return { ok: true };
  }
}
