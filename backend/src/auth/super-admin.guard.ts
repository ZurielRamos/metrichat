import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PlatformRole, resolvePlatformRole } from './platform-permissions';

/**
 * Exige el rol de owner de plataforma (antes "SuperAdmin"). Usar DESPUÉS de JwtAuthGuard.
 *
 * Mira el rol de plataforma y no solo `isSuperAdmin`: durante el plazo de gracia de la verificación en
 * dos pasos la sesión conserva el rol (para usar el panel) pero `isSuperAdmin` queda en falso, que es
 * lo que impide entrar a las cuentas de clientes sin el segundo factor.
 */
@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (resolvePlatformRole(request.user) !== PlatformRole.OWNER) {
      throw new ForbiddenException('Se requieren permisos de Super Administrador');
    }
    return true;
  }
}
