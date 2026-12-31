import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuditService } from '../../audit/audit.service';
import { AuthService } from '../auth.service';
import { JwtAuthGuard } from '../jwt-auth.guard';
import { TwoFactorMethodsService } from './two-factor-methods.service';
import { TwoFactorService } from './two-factor.service';

const CHANNEL_LABEL = { email: 'correo', whatsapp: 'WhatsApp', sms: 'SMS' } as const;
const codeOf = (body: unknown) => String((body as { code?: unknown })?.code ?? '').slice(0, 40);

/**
 * Métodos de verificación de la persona con sesión.
 *  - Primera configuración (aún sin método fuerte): solo app autenticadora o llave de acceso.
 *  - Con la verificación activa: todo cambio exige una sesión que pasó el segundo paso.
 */
@Controller('auth/2fa')
@UseGuards(JwtAuthGuard)
export class TwoFactorController {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly methods: TwoFactorMethodsService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  /** Sesión verificada, o configuración inicial (sin método fuerte todavía, dentro o fuera del plazo). */
  private assertCanEnrollStrong(req: any) {
    const tf = req.user?.twoFactor;
    if (tf?.verified || (tf?.required && !tf?.enabled)) return;
    throw new ForbiddenException('Inicia sesión con la verificación en dos pasos para cambiar tus métodos');
  }
  private assertVerified(req: any) {
    if (!req.user?.twoFactor?.verified) throw new ForbiddenException('Inicia sesión con la verificación en dos pasos para cambiar tus métodos');
  }
  private log(req: any, action: string, metadata?: Record<string, unknown>) {
    return this.audit.log({ adminUserId: req.user.id, adminEmail: req.user.email, action, targetType: 'user', targetId: req.user.id, targetLabel: req.user.email, metadata });
  }
  /** Si fue el primer método fuerte: códigos de recuperación y una sesión ya verificada. */
  private async withActivation(req: any, recoveryCodes: string[] | null) {
    return recoveryCodes ? { recoveryCodes, session: await this.auth.verifiedSession(req.user.id) } : { recoveryCodes: null };
  }

  @Get()
  status(@Req() req: any) {
    return this.twoFactor.status(req.user.id);
  }

  // ── App autenticadora ──

  @Post('setup')
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  setup(@Req() req: any) {
    this.assertCanEnrollStrong(req);
    return this.twoFactor.startSetup(req.user.id);
  }

  @Post('enable')
  @HttpCode(200)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async enable(@Body() body: unknown, @Req() req: any) {
    this.assertCanEnrollStrong(req);
    const { recoveryCodes } = await this.twoFactor.confirmSetup(req.user.id, codeOf(body));
    await this.log(req, 'auth.2fa.totp_added');
    if (!recoveryCodes) await this.twoFactor.notifyMethodChange(req.user.id, 'method_added', 'la app autenticadora');
    return this.withActivation(req, recoveryCodes);
  }

  @Delete('totp')
  async removeTotp(@Req() req: any) {
    this.assertVerified(req);
    await this.twoFactor.removeTotp(req.user.id);
    await this.log(req, 'auth.2fa.totp_removed');
    await this.twoFactor.notifyMethodChange(req.user.id, 'method_removed', 'la app autenticadora');
    return { ok: true };
  }

  // ── Llaves de acceso ──

  @Post('passkeys/options')
  @HttpCode(200)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  passkeyOptions(@Req() req: any) {
    this.assertCanEnrollStrong(req);
    return this.methods.passkeyRegistrationOptions(req.user.id);
  }

  @Post('passkeys')
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async addPasskey(@Body() body: { response?: any; label?: string }, @Req() req: any) {
    this.assertCanEnrollStrong(req);
    const out = await this.methods.registerPasskey(req.user.id, body?.response, body?.label);
    await this.log(req, 'auth.2fa.passkey_added', { label: out.passkey.label });
    if (!out.recoveryCodes) await this.twoFactor.notifyMethodChange(req.user.id, 'method_added', `la llave de acceso «${out.passkey.label}»`);
    return { passkey: out.passkey, ...(await this.withActivation(req, out.recoveryCodes)) };
  }

  @Delete('passkeys/:id')
  async removePasskey(@Param('id', ParseUUIDPipe) id: string, @Req() req: any) {
    this.assertVerified(req);
    const { label } = await this.methods.removePasskey(req.user.id, id);
    await this.log(req, 'auth.2fa.passkey_removed', { id, label });
    await this.twoFactor.notifyMethodChange(req.user.id, 'method_removed', `la llave de acceso «${label}»`);
    return { ok: true };
  }

  // ── Respaldos ──

  @Post('backup/:channel')
  @HttpCode(200)
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  startBackup(@Param('channel') channel: string, @Body() body: { phone?: string }, @Req() req: any) {
    this.assertVerified(req);
    return this.methods.startBackup(req.user.id, this.channel(channel), body?.phone);
  }

  @Post('backup/:channel/confirm')
  @HttpCode(200)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async confirmBackup(@Param('channel') channel: string, @Body() body: unknown, @Req() req: any) {
    this.assertVerified(req);
    const out = await this.methods.confirmBackup(req.user.id, this.channel(channel), codeOf(body));
    await this.log(req, out.changed ? 'auth.2fa.backup_changed' : 'auth.2fa.backup_added', { channel });
    await this.twoFactor.notifyMethodChange(req.user.id, out.changed ? 'method_changed' : 'method_added', `${CHANNEL_LABEL[this.channel(channel)]} (${out.destination})`);
    return out;
  }

  @Delete('backup/:channel')
  async removeBackup(@Param('channel') channel: string, @Req() req: any) {
    this.assertVerified(req);
    await this.methods.removeBackup(req.user.id, this.channel(channel));
    await this.log(req, 'auth.2fa.backup_removed', { channel });
    await this.twoFactor.notifyMethodChange(req.user.id, 'method_removed', `el respaldo por ${CHANNEL_LABEL[this.channel(channel)]}`);
    return { ok: true };
  }

  /** Abandona un cambio de número sin confirmar. */
  @Delete('backup/:channel/pending')
  async cancelChange(@Param('channel') channel: string, @Req() req: any) {
    this.assertVerified(req);
    await this.methods.cancelPhoneChange(req.user.id, this.channel(channel));
    return { ok: true };
  }

  private channel(c: string): 'email' | 'whatsapp' | 'sms' {
    if (c !== 'email' && c !== 'whatsapp' && c !== 'sms') throw new ForbiddenException('Método inválido');
    return c;
  }

  // ── Preferencia y recuperación ──

  @Patch('preferred')
  setPreferred(@Body() body: { method?: string }, @Req() req: any) {
    this.assertVerified(req);
    return this.twoFactor.setPreferred(req.user.id, body?.method);
  }

  /** Nuevos códigos de recuperación, confirmando con la app (`code`) o una llave (`passkey`). */
  @Post('recovery-codes/options')
  @HttpCode(200)
  recoveryPasskeyOptions(@Req() req: any) {
    this.assertVerified(req);
    return this.twoFactor.passkeyLoginOptions(req.user.id);
  }

  @Post('recovery-codes')
  @HttpCode(200)
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  async regenerate(@Body() body: { code?: string; passkey?: any }, @Req() req: any) {
    this.assertVerified(req);
    const out = await this.twoFactor.regenerateRecoveryCodes(req.user.id, { code: body?.code, passkey: body?.passkey });
    await this.log(req, 'auth.2fa.recovery_regenerated');
    return out;
  }
}
