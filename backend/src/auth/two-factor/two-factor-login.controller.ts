import { BadRequestException, Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from '../auth.service';
import type { LoginMethod } from './two-factor.service';

const LOGIN_METHODS: LoginMethod[] = ['totp', 'recovery', 'email', 'whatsapp', 'sms'];

type ChallengeBody = { challengeToken?: string; code?: string; method?: string; response?: any };
const token = (b: ChallengeBody) => String(b?.challengeToken ?? '');

/**
 * Segundo paso del inicio de sesión. Público: se identifica con el token de desafío (5 minutos) que
 * entrega el primer paso. Con límite de intentos por IP además del bloqueo por usuario.
 */
@Controller('auth/2fa')
export class TwoFactorLoginController {
  constructor(private readonly auth: AuthService) {}

  /** Con un código: de la app, de recuperación, o enviado por correo o WhatsApp. */
  @Post('verify')
  @HttpCode(200)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  verify(@Body() body: ChallengeBody) {
    const method = body?.method ? (String(body.method) as LoginMethod) : undefined;
    if (method && !LOGIN_METHODS.includes(method)) throw new BadRequestException('Método inválido');
    return this.auth.completeTwoFactor(token(body), String(body?.code ?? '').slice(0, 40), method);
  }

  /** Envía el código por correo, WhatsApp o SMS. */
  @Post('send')
  @HttpCode(200)
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  send(@Body() body: ChallengeBody) {
    if (body?.method !== 'email' && body?.method !== 'whatsapp' && body?.method !== 'sms') throw new BadRequestException('Método inválido');
    return this.auth.sendChallengeCode(token(body), body.method);
  }

  /** Opciones para que el navegador pida la llave de acceso. */
  @Post('passkey/options')
  @HttpCode(200)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  passkeyOptions(@Body() body: ChallengeBody) {
    return this.auth.passkeyChallengeOptions(token(body));
  }

  @Post('passkey/verify')
  @HttpCode(200)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  passkeyVerify(@Body() body: ChallengeBody) {
    return this.auth.completeWithPasskey(token(body), body?.response);
  }
}
