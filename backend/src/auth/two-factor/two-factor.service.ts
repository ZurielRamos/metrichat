import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import * as QRCode from 'qrcode';
import { Repository } from 'typeorm';
import { MailService } from '../../mail/mail.service';
import { User } from '../../users/user.entity';
import { resolvePlatformRole } from '../platform-permissions';
import { OtpChannel, OtpChannelsService, maskEmail, maskPhone } from './otp-channels.service';
import { PasskeysService } from './passkeys.service';
import { MfaMethodType, UserMfaMethod } from './two-factor.entity';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  matchRecoveryCode,
  normalizeRecoveryCode,
  otpauthUrl,
  verifyTotp,
} from './totp';

const ISSUER = 'Metri.chat';
/** Tras 5 intentos errados seguidos (de cualquier método), la verificación se bloquea 15 minutos. */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

export type LoginMethod = MfaMethodType | 'recovery';

const SECRET_COLUMNS = {
  id: true,
  name: true,
  email: true,
  isSuperAdmin: true,
  platformRole: true,
  isActive: true,
  twoFactorSecret: true,
  twoFactorPendingSecret: true,
  twoFactorEnabledAt: true,
  twoFactorRecoveryCodes: true,
  twoFactorLastStep: true,
  twoFactorFailedAttempts: true,
  twoFactorLockedUntil: true,
  twoFactorPreferred: true,
} as const;

const isDigits = (code: string) => /^\d[\d\s]*$/.test(code);

/**
 * Verificación en dos pasos, obligatoria para los usuarios de plataforma.
 *
 * Política: cada persona debe tener al menos un método fuerte (app autenticadora o llave de acceso).
 * Correo y WhatsApp son solo respaldos y se agregan después. `twoFactorEnabledAt` marca que tiene un
 * método fuerte (la verificación está activa).
 *
 * Los códigos inválidos y los bloqueos responden 400 (no 401): el cliente web cierra la sesión ante
 * cualquier 401, y un código mal escrito no debe sacar a la persona.
 */
@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger(TwoFactorService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserMfaMethod) private readonly methods: Repository<UserMfaMethod>,
    private readonly config: ConfigService,
    private readonly otp: OtpChannelsService,
    private readonly passkeys: PasskeysService,
    @Optional() private readonly mail?: MailService,
  ) {}

  /** Clave maestra del cifrado de los secretos. Cambiarla invalida las apps autenticadoras configuradas. */
  private get masterKey(): string {
    return String(this.config.get('TWO_FACTOR_ENCRYPTION_KEY') || this.config.get('JWT_SECRET', 'stratecast-super-secret-key'));
  }

  static isRequiredFor(user: { isSuperAdmin?: boolean; platformRole?: string | null }): boolean {
    return !!resolvePlatformRole(user);
  }

  async load(userId: string): Promise<User> {
    const user = await this.users.findOne({ where: { id: userId }, select: SECRET_COLUMNS, loadEagerRelations: false });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  private methodsOf(userId: string) {
    return this.methods.find({ where: { userId }, order: { createdAt: 'ASC' } });
  }

  /** Métodos con los que puede completar el inicio de sesión, y el que se ofrece primero. */
  async loginMethods(userId: string): Promise<{ methods: LoginMethod[]; preferred: LoginMethod | null }> {
    const u = await this.load(userId);
    const rows = (await this.methodsOf(userId)).filter((m) => m.verifiedAt);
    const methods: LoginMethod[] = [];
    if (rows.some((m) => m.type === 'passkey')) methods.push('passkey');
    if (u.twoFactorSecret) methods.push('totp');
    if (rows.some((m) => m.type === 'email')) methods.push('email');
    if (rows.some((m) => m.type === 'whatsapp') && this.otp.whatsappAvailable) methods.push('whatsapp');
    if (rows.some((m) => m.type === 'sms') && this.otp.smsAvailable) methods.push('sms');
    if (u.twoFactorRecoveryCodes?.length) methods.push('recovery');
    const preferred = methods.includes(u.twoFactorPreferred as LoginMethod) ? (u.twoFactorPreferred as LoginMethod) : (methods[0] ?? null);
    return { methods, preferred };
  }

  async status(userId: string) {
    const u = await this.load(userId);
    const rows = await this.methodsOf(userId);
    const email = rows.find((m) => m.type === 'email');
    const whatsapp = rows.find((m) => m.type === 'whatsapp');
    const sms = rows.find((m) => m.type === 'sms');
    const { preferred } = await this.loginMethods(userId);
    return {
      required: TwoFactorService.isRequiredFor(u),
      enabled: !!u.twoFactorEnabledAt,
      enabledAt: u.twoFactorEnabledAt,
      preferred,
      recoveryCodesLeft: u.twoFactorEnabledAt ? (u.twoFactorRecoveryCodes?.length ?? 0) : 0,
      totp: { enabled: !!u.twoFactorSecret },
      passkeys: rows
        .filter((m) => m.type === 'passkey')
        .map((m) => ({ id: m.id, label: m.label, deviceType: m.deviceType, backedUp: m.backedUp, createdAt: m.createdAt, lastUsedAt: m.lastUsedAt })),
      email: email ? { enabled: !!email.verifiedAt, pending: !email.verifiedAt, address: maskEmail(u.email) } : { enabled: false, pending: false, address: maskEmail(u.email) },
      whatsapp: {
        available: this.otp.whatsappAvailable,
        enabled: !!whatsapp?.verifiedAt,
        pending: !!whatsapp && !whatsapp.verifiedAt,
        phone: whatsapp?.phone ? maskPhone(whatsapp.phone) : null,
        pendingPhone: whatsapp?.verifiedAt && whatsapp.pendingPhone ? maskPhone(whatsapp.pendingPhone) : null,
      },
      sms: {
        available: this.otp.smsAvailable,
        enabled: !!sms?.verifiedAt,
        pending: !!sms && !sms.verifiedAt,
        phone: sms?.phone ? maskPhone(sms.phone) : null,
        pendingPhone: sms?.verifiedAt && sms.pendingPhone ? maskPhone(sms.pendingPhone) : null,
      },
    };
  }

  /**
   * Primer método fuerte: activa la verificación y entrega los códigos de recuperación (una sola vez).
   * Si ya estaba activa no cambia nada y devuelve null.
   */
  async activate(u: Pick<User, 'id' | 'email' | 'name' | 'twoFactorEnabledAt'>, method: MfaMethodType): Promise<string[] | null> {
    if (u.twoFactorEnabledAt) return null;
    const recoveryCodes = generateRecoveryCodes();
    await this.users.update(u.id, { twoFactorEnabledAt: new Date(), twoFactorRecoveryCodes: recoveryCodes.map(hashRecoveryCode), twoFactorPreferred: method, twoFactorFailedAttempts: 0, twoFactorLockedUntil: null });
    void this.mail?.sendTwoFactorNotice({ to: u.email, name: u.name, event: 'enabled' });
    return recoveryCodes;
  }

  /** Cantidad de métodos fuertes (para no dejar a la persona sin ninguno). */
  async strongCount(userId: string): Promise<number> {
    const u = await this.load(userId);
    const keys = await this.methods.count({ where: { userId, type: 'passkey' } });
    return keys + (u.twoFactorSecret ? 1 : 0);
  }

  // ── App autenticadora ───────────────────────────────────

  /** Paso 1: genera un secreto nuevo (pendiente) y el QR para escanear. */
  async startSetup(userId: string) {
    const u = await this.load(userId);
    if (!TwoFactorService.isRequiredFor(u)) throw new ForbiddenException('La verificación en dos pasos es para usuarios de plataforma');
    if (u.twoFactorSecret) throw new ConflictException('La app autenticadora ya está configurada');
    const secret = generateSecret();
    await this.users.update(u.id, { twoFactorPendingSecret: encryptSecret(secret, this.masterKey) });
    const url = otpauthUrl(secret, u.email, ISSUER);
    return { secret, otpauthUrl: url, qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 240 }) };
  }

  /** Paso 2: confirma con un código de la app. Si es el primer método fuerte, entrega los códigos de recuperación. */
  async confirmSetup(userId: string, code: string): Promise<{ recoveryCodes: string[] | null }> {
    const u = await this.load(userId);
    if (u.twoFactorSecret) throw new ConflictException('La app autenticadora ya está configurada');
    if (!u.twoFactorPendingSecret) throw new BadRequestException('Primero inicia la configuración');
    this.assertNotLocked(u);
    const step = verifyTotp(decryptSecret(u.twoFactorPendingSecret, this.masterKey), code);
    if (step === null) {
      await this.registerFailure(u);
      throw new BadRequestException('El código no es válido. Revisa que la hora del celular esté sincronizada.');
    }
    await this.users.update(u.id, { twoFactorSecret: u.twoFactorPendingSecret, twoFactorPendingSecret: null, twoFactorLastStep: step, twoFactorFailedAttempts: 0, twoFactorLockedUntil: null });
    return { recoveryCodes: await this.activate(u, 'totp') };
  }

  async removeTotp(userId: string) {
    const u = await this.load(userId);
    if (!u.twoFactorSecret) throw new BadRequestException('La app autenticadora no está configurada');
    if ((await this.strongCount(userId)) < 2) throw new ConflictException('Agrega una llave de acceso antes de quitar la app autenticadora: necesitas al menos un método fuerte');
    await this.users.update(u.id, { twoFactorSecret: null, twoFactorLastStep: null, ...(u.twoFactorPreferred === 'totp' ? { twoFactorPreferred: 'passkey' } : {}) });
  }

  // ── Inicio de sesión ────────────────────────────────────

  /**
   * Verifica el segundo paso con un código: de la app (`totp`), de recuperación, o enviado por correo,
   * WhatsApp o SMS. Sin método: dígitos = app, letras = recuperación.
   */
  async verify(userId: string, code: string, method?: LoginMethod): Promise<{ method: LoginMethod }> {
    const u = await this.load(userId);
    if (!u.twoFactorEnabledAt) throw new BadRequestException('La verificación en dos pasos no está activa');
    this.assertNotLocked(u);
    const clean = String(code ?? '').trim();
    const kind: LoginMethod = method ?? (isDigits(clean) ? 'totp' : 'recovery');

    if (kind === 'totp' && u.twoFactorSecret && isDigits(clean)) {
      const step = verifyTotp(decryptSecret(u.twoFactorSecret, this.masterKey), clean, { lastStep: u.twoFactorLastStep });
      if (step !== null) {
        // Condicional: si dos verificaciones llegan a la vez con el mismo código, solo una pasa.
        const res = await this.users
          .createQueryBuilder()
          .update()
          .set({ twoFactorLastStep: step, twoFactorFailedAttempts: 0, twoFactorLockedUntil: null })
          .where('id = :id AND (two_factor_last_step IS NULL OR two_factor_last_step < :step)', { id: u.id, step })
          .execute();
        if (res.affected) return { method: 'totp' };
      }
    } else if (kind === 'recovery' && normalizeRecoveryCode(clean).length === 10) {
      const hashes = u.twoFactorRecoveryCodes ?? [];
      const idx = matchRecoveryCode(hashes, clean);
      if (idx >= 0) {
        const remaining = hashes.filter((_, i) => i !== idx);
        const res = await this.users
          .createQueryBuilder()
          .update()
          .set({ twoFactorRecoveryCodes: remaining, twoFactorFailedAttempts: 0, twoFactorLockedUntil: null })
          .where('id = :id AND two_factor_recovery_codes @> :code::jsonb', { id: u.id, code: JSON.stringify([hashes[idx]]) })
          .execute();
        if (res.affected) {
          this.logger.warn(`Usuario ${u.id} entró con un código de recuperación (${remaining.length} restantes)`);
          void this.mail?.sendTwoFactorNotice({ to: u.email, name: u.name, event: 'recovery_used' });
          return { method: 'recovery' };
        }
      }
    } else if (kind === 'email' || kind === 'whatsapp' || kind === 'sms') {
      const enrolled = await this.methods.findOne({ where: { userId, type: kind } });
      if (enrolled?.verifiedAt && (await this.otp.consume(userId, kind, 'login', clean))) {
        await this.methods.update(enrolled.id, { lastUsedAt: new Date() });
        await this.users.update(u.id, { twoFactorFailedAttempts: 0, twoFactorLockedUntil: null });
        return { method: kind };
      }
    }
    await this.registerFailure(u);
    throw new BadRequestException('El código no es válido');
  }

  /** Segundo paso con una llave de acceso. */
  async verifyPasskey(userId: string, response: AuthenticationResponseJSON): Promise<{ method: 'passkey' }> {
    const u = await this.load(userId);
    if (!u.twoFactorEnabledAt) throw new BadRequestException('La verificación en dos pasos no está activa');
    this.assertNotLocked(u);
    if (await this.passkeys.authenticate(userId, response)) {
      await this.users.update(u.id, { twoFactorFailedAttempts: 0, twoFactorLockedUntil: null });
      return { method: 'passkey' };
    }
    await this.registerFailure(u);
    throw new BadRequestException('La llave de acceso no fue aceptada');
  }

  async passkeyLoginOptions(userId: string) {
    const u = await this.load(userId);
    this.assertNotLocked(u);
    return this.passkeys.authenticationOptions(userId);
  }

  /** Envía el código de inicio de sesión por un método de respaldo ya confirmado. */
  async sendLoginCode(userId: string, channel: OtpChannel) {
    const u = await this.load(userId);
    this.assertNotLocked(u);
    const enrolled = await this.methods.findOne({ where: { userId, type: channel } });
    if (!enrolled?.verifiedAt) throw new BadRequestException(`No tienes ${{ email: 'el correo', whatsapp: 'WhatsApp', sms: 'SMS' }[channel]} como método de verificación`);
    if (!this.otp.available(channel)) throw new BadRequestException('Ese método no está disponible ahora. Usa otro.');
    return this.otp.send({ userId, name: u.name, channel, destination: channel === 'email' ? u.email : enrolled.phone!, purpose: 'login' });
  }

  /**
   * Aviso por correo de un cambio en los métodos. La primera activación ya tiene su propio aviso
   * (`enabled`), así que no se duplica.
   */
  async notifyMethodChange(userId: string, event: 'method_added' | 'method_removed' | 'method_changed', method: string) {
    const u = await this.load(userId);
    void this.mail?.sendTwoFactorNotice({ to: u.email, name: u.name, event, method });
  }

  // ── Preferencias y recuperación ─────────────────────────

  async setPreferred(userId: string, method: unknown) {
    const { methods } = await this.loginMethods(userId);
    if (typeof method !== 'string' || method === 'recovery' || !methods.includes(method as LoginMethod)) throw new BadRequestException('Método no disponible');
    await this.users.update(userId, { twoFactorPreferred: method });
    return { preferred: method };
  }

  /** Nuevos códigos de recuperación (los anteriores dejan de servir). Pide un código de la app o una llave. */
  async regenerateRecoveryCodes(userId: string, proof: { code?: string; passkey?: AuthenticationResponseJSON }): Promise<{ recoveryCodes: string[] }> {
    const u = await this.load(userId);
    if (!u.twoFactorEnabledAt) throw new BadRequestException('La verificación en dos pasos no está activa');
    if (proof.passkey) await this.verifyPasskey(userId, proof.passkey);
    else if (u.twoFactorSecret && isDigits(String(proof.code ?? '').trim())) await this.verify(userId, String(proof.code), 'totp');
    else throw new BadRequestException('Confirma con un código de la app autenticadora o con una llave de acceso');
    const recoveryCodes = generateRecoveryCodes();
    await this.users.update(u.id, { twoFactorRecoveryCodes: recoveryCodes.map(hashRecoveryCode) });
    void this.mail?.sendTwoFactorNotice({ to: u.email, name: u.name, event: 'recovery_regenerated' });
    return { recoveryCodes };
  }

  /** Un owner de plataforma la reinicia (p. ej. si la persona perdió sus dispositivos). Borra todos los métodos. */
  async reset(targetUserId: string, actor: { id: string; email: string; name?: string }) {
    if (targetUserId === actor.id) throw new ForbiddenException('No puedes reiniciar tu propia verificación en dos pasos: pídeselo a otro owner');
    const u = await this.load(targetUserId);
    await this.users.update(u.id, {
      twoFactorSecret: null,
      twoFactorPendingSecret: null,
      twoFactorEnabledAt: null,
      twoFactorRecoveryCodes: null,
      twoFactorLastStep: null,
      twoFactorFailedAttempts: 0,
      twoFactorLockedUntil: null,
      twoFactorPreferred: null,
      // Sin plazo: quien pidió el reinicio ya probó su identidad y debe configurarla al entrar.
      twoFactorGraceUntil: new Date(),
      twoFactorWebauthnChallenge: null,
      twoFactorWebauthnExpires: null,
    });
    await this.methods.delete({ userId: u.id });
    await this.otp.clear(u.id);
    void this.mail?.sendTwoFactorNotice({ to: u.email, name: u.name, event: 'reset', by: actor.name ?? actor.email });
    return { email: u.email, wasEnabled: !!u.twoFactorEnabledAt };
  }

  assertNotLocked(u: Pick<User, 'twoFactorLockedUntil'>) {
    if (u.twoFactorLockedUntil && u.twoFactorLockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((u.twoFactorLockedUntil.getTime() - Date.now()) / 60_000);
      throw new BadRequestException(`Demasiados intentos fallidos. Intenta de nuevo en ${minutes} minuto(s).`);
    }
  }

  async registerFailure(u: Pick<User, 'id'>) {
    // Incremento atómico: varios intentos simultáneos cuentan todos.
    const [row] = await this.users.query(
      `UPDATE users SET two_factor_failed_attempts = two_factor_failed_attempts + 1,
              two_factor_locked_until = CASE WHEN two_factor_failed_attempts + 1 >= $2 THEN now() + ($3 || ' minutes')::interval ELSE two_factor_locked_until END
        WHERE id = $1 RETURNING two_factor_failed_attempts AS n`,
      [u.id, MAX_FAILED_ATTEMPTS, String(LOCK_MINUTES)],
    );
    const attempts = Array.isArray(row) ? row[0]?.n : row?.n;
    if (attempts >= MAX_FAILED_ATTEMPTS) this.logger.warn(`Verificación en dos pasos bloqueada para ${u.id} tras ${attempts} intentos`);
  }
}
