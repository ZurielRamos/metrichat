import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PlatformPermissionGuard, RequirePlatformPermission } from '../auth/platform-permission.guard';
import { AccountsService, type AccountsQuery } from './accounts.service';

/**
 * Cuentas en el panel de la plataforma. Consultar: `tenants.read`. Cambiar: `tenants.manage`.
 * Entrar como soporte: `tenants.support` (exige la verificación en dos pasos).
 */
@Controller('admin/accounts')
@UseGuards(JwtAuthGuard, PlatformPermissionGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @RequirePlatformPermission('tenants.read')
  list(@Query() q: AccountsQuery) {
    return this.accounts.list(q);
  }

  @Get('stats')
  @RequirePlatformPermission('tenants.read')
  stats() {
    return this.accounts.stats();
  }

  @Get(':id')
  @RequirePlatformPermission('tenants.read')
  overview(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.overview(id);
  }

  @Get(':id/transactions')
  @RequirePlatformPermission('tenants.read')
  transactions(@Param('id', ParseUUIDPipe) id: string, @Query() q: { page?: string; limit?: string }) {
    return this.accounts.transactions(id, q);
  }

  @Get(':id/activity')
  @RequirePlatformPermission('tenants.read')
  activity(@Param('id', ParseUUIDPipe) id: string, @Query() q: { source?: string; page?: string; limit?: string }) {
    return this.accounts.activity(id, q);
  }

  @Patch(':id')
  @RequirePlatformPermission('tenants.manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>, @Req() req: any) {
    return this.accounts.update(id, body ?? {}, AccountsService.actorOf(req));
  }

  @Put(':id/status')
  @RequirePlatformPermission('tenants.manage')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() body: { isActive?: boolean; reason?: string }, @Req() req: any) {
    return this.accounts.setActive(id, body?.isActive === true, body?.reason, AccountsService.actorOf(req));
  }

  @Delete(':id')
  @RequirePlatformPermission('tenants.manage')
  remove(@Param('id', ParseUUIDPipe) id: string, @Body() body: { confirmName?: string; reason?: string }, @Req() req: any) {
    return this.accounts.remove(id, body ?? {}, AccountsService.actorOf(req));
  }

  @Post(':id/support-entry')
  @HttpCode(200)
  @RequirePlatformPermission('tenants.support')
  supportEntry(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @Req() req: any) {
    return this.accounts.supportEntry(id, body?.reason, AccountsService.actorOf(req));
  }
}
