import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PlatformPermissionGuard, RequirePlatformPermission } from '../auth/platform-permission.guard';
import { PeopleService, type PeopleQuery } from './people.service';

const actorOf = (req: any) => ({ id: req.user.id, email: req.user.email });

/** Directorio de personas (usuarios de cuentas): consulta y acciones de soporte con motivo. */
@Controller('admin/people')
@UseGuards(JwtAuthGuard, PlatformPermissionGuard)
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  @RequirePlatformPermission('tenants.read')
  list(@Query() q: PeopleQuery) {
    return this.people.list(q);
  }

  @Get('stats')
  @RequirePlatformPermission('tenants.read')
  stats() {
    return this.people.stats();
  }

  @Get(':id')
  @RequirePlatformPermission('tenants.read')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.people.detail(id);
  }

  @Post(':id/password-reset')
  @RequirePlatformPermission('tenants.manage')
  passwordReset(@Param('id', ParseUUIDPipe) id: string, @Body() body: { reason?: string }, @Req() req: any) {
    return this.people.sendPasswordReset(id, actorOf(req), body?.reason);
  }

  @Post(':id/resend-access')
  @RequirePlatformPermission('tenants.manage')
  resendAccess(@Param('id', ParseUUIDPipe) id: string, @Body() body: { tenantId: string; reason?: string }, @Req() req: any) {
    return this.people.resendAccess(id, body?.tenantId, actorOf(req), body?.reason);
  }

  @Put(':id/status')
  @RequirePlatformPermission('tenants.manage')
  setStatus(@Param('id', ParseUUIDPipe) id: string, @Body() body: { isActive: boolean; reason?: string }, @Req() req: any) {
    return this.people.setActive(id, !!body?.isActive, actorOf(req), body?.reason);
  }
}

/** Equipo de la plataforma: lista, invitación por correo y reenvío del acceso. */
@Controller('admin/team')
@UseGuards(JwtAuthGuard, PlatformPermissionGuard)
@RequirePlatformPermission('platform.roles.manage')
export class TeamController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  list() {
    return this.people.team();
  }

  @Post()
  invite(@Body() body: { name?: string; email?: string; platformRole?: string }, @Req() req: any) {
    return this.people.inviteTeamMember(body, actorOf(req));
  }

  @Post(':id/resend-setup')
  resendSetup(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    return this.people.resendTeamSetup(id, actorOf(req));
  }
}
