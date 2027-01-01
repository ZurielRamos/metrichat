import {
  ForbiddenException,
  Req,
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
} from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AssignTenantDto } from './dto/assign-tenant.dto';
import { SyncTenantsDto } from './dto/sync-tenants.dto';
import { UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/super-admin.guard';
import { blockedByTwoFactorGrace, hasPlatformPermission } from '../auth/platform-permissions';

/** Dar o quitar el rol de owner (`isSuperAdmin`) es gestionar roles: exige ese permiso y la verificación en dos pasos. */
function assertCanManageRoles(user: any) {
  if (hasPlatformPermission(user, 'platform.roles.manage')) return;
  if (blockedByTwoFactorGrace(user, 'platform.roles.manage')) {
    throw new ForbiddenException({ statusCode: 403, code: 'TWO_FACTOR_REQUIRED', message: 'Esta acción requiere la verificación en dos pasos. Configúrala para continuar.' });
  }
  throw new ForbiddenException('No tienes permisos para cambiar roles de plataforma');
}

@Controller('users')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Get('stats')
  getStats() {
    return this.usersService.getStats();
  }

  @Get('check-email/:email')
  checkEmail(@Param('email') email: string) {
    return this.usersService.checkEmailAvailability(email);
  }

  @Get('find-by-email/:email')
  findByEmail(@Param('email') email: string) {
    return this.usersService.findByEmail(email);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateUserDto, @Req() req: any) {
    if (dto?.isSuperAdmin) assertCanManageRoles(req.user);
    return this.usersService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @Req() req: any) {
    if (dto?.isSuperAdmin !== undefined) assertCanManageRoles(req.user);
    // Nadie se inhabilita a sí mismo (se quedaría fuera sin poder revertirlo).
    if (dto?.isActive === false && id === req.user?.id) throw new BadRequestException('No puedes inhabilitar tu propio usuario');
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }

  // === Tenant role management ===

  @Get(':id/tenants')
  getUserTenants(@Param('id') id: string) {
    return this.usersService.getUserTenants(id);
  }

  @Post(':id/tenants')
  assignTenant(@Param('id') id: string, @Body() dto: AssignTenantDto) {
    return this.usersService.assignTenant(id, dto);
  }

  /**
   * Reconcilia TODAS las cuentas del usuario en una sola operación atómica.
   * El body representa el estado final deseado; reemplaza al flujo frágil de
   * "borrar todo y recrear" que podía dejar al usuario sin cuentas.
   */
  @Put(':id/tenants')
  syncTenants(@Param('id') id: string, @Body() dto: SyncTenantsDto) {
    return this.usersService.syncTenants(id, dto);
  }

  @Delete(':id/tenants/:tenantId')
  removeTenantRole(
    @Param('id') id: string,
    @Param('tenantId') tenantId: string,
  ) {
    return this.usersService.removeTenantRole(id, tenantId);
  }
}
