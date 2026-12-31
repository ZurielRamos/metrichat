import { ForbiddenException } from '@nestjs/common';

/**
 * Rechazo de acceso a una cuenta. Si la persona es de la plataforma y está dentro del plazo para
 * configurar la verificación en dos pasos, se le explica que es eso lo que falta (el cliente muestra
 * el botón para configurarla) en lugar de un "sin acceso" genérico.
 */
export function noTenantAccess(user: { twoFactorGrace?: boolean } | null | undefined, message = 'No tienes acceso a esta cuenta') {
  if (user?.twoFactorGrace) {
    return new ForbiddenException({
      statusCode: 403,
      code: 'TWO_FACTOR_REQUIRED',
      message: 'Entrar a las cuentas de clientes requiere la verificación en dos pasos. Configúrala para continuar.',
    });
  }
  return new ForbiddenException(message);
}
