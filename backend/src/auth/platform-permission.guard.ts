import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformPermission, blockedByTwoFactorGrace, hasPlatformPermission } from './platform-permissions';

export const PLATFORM_PERMISSION_KEY = 'platformPermissions';

/**
 * Exige que el usuario de plataforma tenga TODOS los permisos indicados.
 * Usar junto a `JwtAuthGuard` y `PlatformPermissionGuard`.
 */
export const RequirePlatformPermission = (...permissions: PlatformPermission[]) =>
  SetMetadata(PLATFORM_PERMISSION_KEY, permissions);

@Injectable()
export class PlatformPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PlatformPermission[] | undefined>(PLATFORM_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // Sin metadata, la ruta no declaró permisos: se niega por defecto.
    if (!required || required.length === 0) {
      throw new ForbiddenException('Ruta de plataforma sin permisos declarados');
    }
    const user = context.switchToHttp().getRequest().user;
    if (!required.every((p) => hasPlatformPermission(user, p))) {
      if (required.some((p) => blockedByTwoFactorGrace(user, p))) {
        throw new ForbiddenException({ statusCode: 403, code: 'TWO_FACTOR_REQUIRED', message: 'Esta acción requiere la verificación en dos pasos. Configúrala para continuar.' });
      }
      throw new ForbiddenException('No tienes permisos de plataforma para esta acción');
    }
    return true;
  }
}
