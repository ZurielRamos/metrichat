import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SignupService } from './signup.service';

/**
 * Registro autoservicio con prueba gratis. Las rutas públicas están limitadas por IP; el
 * asistente final exige la sesión que se obtiene al verificar el correo.
 */
@Controller('signup')
export class SignupController {
  constructor(private readonly signup: SignupService) {}

  /** Paso 1: nombre, correo y contraseña. Envía un código de 6 dígitos al correo. */
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  @Post('start')
  start(@Body() body: { name?: string; email?: string; password?: string; hp?: string }, @Req() req: any) {
    return this.signup.start(body ?? {}, req.ip ?? null);
  }

  @Throttle({ short: { limit: 3, ttl: 60000 } })
  @Post('resend')
  resend(@Body() body: { email?: string }) {
    return this.signup.resend(body?.email);
  }

  /** Paso 2: el código del correo. Responde con la sesión y manda a /onboarding. */
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @Post('verify')
  verify(@Body() body: { email?: string; code?: string }) {
    return this.signup.verify(body?.email, body?.code);
  }

  /** Alternativa a los pasos 1 y 2: Google ya verificó el correo. */
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  @Post('google')
  google(@Body() body: { credential?: string }, @Req() req: any) {
    return this.signup.startWithGoogle(body?.credential, req.ip ?? null);
  }

  /** Paso 3: empresa, equipo y WhatsApp. Crea la cuenta y arranca la prueba. */
  @UseGuards(JwtAuthGuard)
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  @Post('onboarding')
  onboarding(@Body() body: Record<string, unknown>, @Req() req: any) {
    return this.signup.completeOnboarding(req.user.id, body ?? {});
  }
}
