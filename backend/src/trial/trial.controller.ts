import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/super-admin.guard';
import { TenantAccessGuard } from '../auth/tenant-access.guard';
import { TrialService } from './trial.service';

@Controller('tenants/:tenantId/trial')
@UseGuards(JwtAuthGuard)
export class TrialController {
  constructor(private readonly trial: TrialService) {}

  /** Estado de la prueba de la cuenta: días, créditos y límites. Lo consulta el banner de la app. */
  @Get()
  @UseGuards(TenantAccessGuard)
  status(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.trial.getStatus(tenantId);
  }

  /** Superadmin: regala días (y créditos) a una prueba, también si ya venció. */
  @Post('extend')
  @UseGuards(SuperAdminGuard)
  extend(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: { days?: number; credits?: number }) {
    return this.trial.extend(tenantId, Number(body?.days), body?.credits === undefined ? 0 : Number(body.credits));
  }

  /** Superadmin: la cuenta contrató un plan. Levanta los límites de la prueba. */
  @Post('convert')
  @UseGuards(SuperAdminGuard)
  convert(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.trial.convert(tenantId);
  }
}
