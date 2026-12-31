import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { MailService } from '../../mail/mail.service';
import { SmsService } from '../../campaigns/sms.service';
import { TwoFactorCode } from './two-factor.entity';

export const OTP_TTL_MINUTES = 10;
export const OTP_RESEND_SECONDS = 60;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;

export type OtpChannel = 'email' | 'whatsapp' | 'sms';

const CHANNEL_NAME: Record<OtpChannel, string> = { email: 'correo', whatsapp: 'WhatsApp', sms: 'SMS' };

/** +573001234567 → +57 ••• ••• 4567 ; ana.perez@gmail.com → an•••@gmail.com */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 3)} ••• ••• ${phone.slice(-4)}`;
}
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  return `${user.slice(0, 2)}•••@${domain}`;
}

/** Número de WhatsApp en E.164: + y de 8 a 15 dígitos (se aceptan espacios y guiones al escribirlo). */
export function normalizePhone(raw: unknown): string {
  const s = String(raw ?? '').replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(s)) throw new BadRequestException('Escribe el número con indicativo de país, p. ej. +57 300 123 4567');
  return s;
}

/**
 * Códigos de un solo uso por correo, WhatsApp o SMS (métodos de respaldo). El SMS sale por
 * Labsmobile con las credenciales de la plataforma (`LABSMOBILE_USERNAME`, `LABSMOBILE_TOKEN`).
 * Límites: un envío por minuto,
 * cinco por hora, cinco intentos por código y diez minutos de vigencia.
 */
@Injectable()
export class OtpChannelsService {
  private readonly logger = new Logger(OtpChannelsService.name);

  constructor(
    @InjectRepository(TwoFactorCode) private readonly codes: Repository<TwoFactorCode>,
    private readonly config: ConfigService,
    @Optional() private readonly mail?: MailService,
    @Optional() private readonly sms?: SmsService,
  ) {}

  private get secret(): string {
    return String(this.config.get('TWO_FACTOR_ENCRYPTION_KEY') || this.config.get('JWT_SECRET', 'stratecast-super-secret-key'));
  }

  private hash(userId: string, code: string): string {
    return createHmac('sha256', this.secret).update(`2fa-otp:${userId}:${code}`).digest('hex');
  }

  // ── WhatsApp de la plataforma ───────────────────────────

  /**
   * WhatsApp Cloud API con el número propio de la plataforma (no con los canales de los clientes) y una
   * plantilla de autenticación aprobada por Meta, con el código como variable y botón "Copiar código".
   */
  private get whatsapp() {
    const phoneNumberId = String(this.config.get('WHATSAPP_2FA_PHONE_NUMBER_ID', '') || '').trim();
    const token = String(this.config.get('WHATSAPP_2FA_ACCESS_TOKEN', '') || '').trim();
    const template = String(this.config.get('WHATSAPP_2FA_TEMPLATE', '') || '').trim();
    const language = String(this.config.get('WHATSAPP_2FA_TEMPLATE_LANG', 'es') || 'es').trim();
    const withButton = String(this.config.get('WHATSAPP_2FA_TEMPLATE_BUTTON', 'true')) !== 'false';
    return { phoneNumberId, token, template, language, withButton, configured: !!(phoneNumberId && token && template) };
  }

  get whatsappAvailable(): boolean {
    return this.whatsapp.configured;
  }

  get smsAvailable(): boolean {
    return !!this.sms && !!String(this.config.get('LABSMOBILE_USERNAME', '') || '').trim() && !!String(this.config.get('LABSMOBILE_TOKEN', '') || '').trim();
  }

  available(channel: OtpChannel): boolean {
    return channel === 'email' ? !!this.mail : channel === 'whatsapp' ? this.whatsappAvailable : this.smsAvailable;
  }

  private async sendSms(to: string, code: string) {
    if (!this.smsAvailable) throw new ServiceUnavailableException('El envío por SMS no está configurado en la plataforma');
    // Remitente alfanumérico opcional (donde el país lo permita); si no, el de la cuenta de Labsmobile.
    const sender = String(this.config.get('SMS_2FA_SENDER', '') || '').trim() || undefined;
    const message = `Metri.chat: tu código de verificación es ${code}. Vence en ${OTP_TTL_MINUTES} minutos. No lo compartas con nadie.`;
    const result = await this.sms!.sendSms(to, message, sender);
    if (!result.success) {
      this.logger.error(`SMS 2FA no enviado: ${result.error}`);
      throw new ServiceUnavailableException('No pudimos enviar el código por SMS. Usa otro método.');
    }
  }

  private async sendWhatsApp(to: string, code: string) {
    const wa = this.whatsapp;
    if (!wa.configured) throw new ServiceUnavailableException('El envío por WhatsApp no está configurado en la plataforma');
    const components: unknown[] = [{ type: 'body', parameters: [{ type: 'text', text: code }] }];
    if (wa.withButton) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] });
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(wa.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${wa.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: to.replace(/^\+/, ''),
        type: 'template',
        template: { name: wa.template, language: { code: wa.language }, components },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.logger.error(`WhatsApp 2FA respondió ${res.status}: ${body.slice(0, 300)}`);
      throw new ServiceUnavailableException('No pudimos enviar el código por WhatsApp. Usa otro método.');
    }
  }

  // ── Envío y verificación ────────────────────────────────

  /** Crea y envía un código. Respeta los límites de reenvío. */
  async send(params: { userId: string; name: string; channel: OtpChannel; destination: string; purpose: 'login' | 'enroll'; methodId?: string | null }) {
    const { userId, channel, purpose } = params;
    const lastHour = await this.codes.find({
      where: { userId, channel, createdAt: MoreThan(new Date(Date.now() - 3600_000)) },
      order: { createdAt: 'DESC' },
    });
    // La espera de reenvío es por propósito (confirmar el método no frena el código de inicio de sesión);
    // el tope por hora cuenta todos los envíos del canal.
    const last = lastHour.find((c) => c.purpose === purpose);
    if (last && Date.now() - last.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      const wait = Math.ceil((OTP_RESEND_SECONDS * 1000 - (Date.now() - last.createdAt.getTime())) / 1000);
      throw new HttpException(`Espera ${wait} segundos para pedir otro código`, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (lastHour.length >= OTP_MAX_PER_HOUR) {
      throw new HttpException('Pediste demasiados códigos. Intenta en una hora o usa otro método.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // Un código nuevo invalida los anteriores del mismo canal y propósito.
    await this.codes.update({ userId, channel, purpose, consumedAt: IsNull() }, { consumedAt: new Date() });
    const row = await this.codes.save(
      this.codes.create({
        userId,
        channel,
        purpose,
        methodId: params.methodId ?? null,
        codeHash: this.hash(userId, code),
        expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000),
      }),
    );
    try {
      if (channel === 'email') {
        if (!this.mail) throw new ServiceUnavailableException('El correo no está disponible');
        await this.mail.sendTwoFactorCode({ to: params.destination, name: params.name, code, expiresInMinutes: OTP_TTL_MINUTES, purpose });
      } else if (channel === 'whatsapp') {
        await this.sendWhatsApp(params.destination, code);
      } else {
        await this.sendSms(params.destination, code);
      }
    } catch (err) {
      // Si no salió, el código no cuenta para el límite ni queda vigente.
      await this.codes.delete({ id: row.id });
      if (err instanceof HttpException) throw err;
      this.logger.error(`No se pudo enviar el código por ${channel}: ${(err as Error).message}`);
      throw new ServiceUnavailableException(`No pudimos enviar el código por ${CHANNEL_NAME[channel]}. Usa otro método.`);
    }
    return {
      sentTo: channel === 'email' ? maskEmail(params.destination) : maskPhone(params.destination),
      expiresInMinutes: OTP_TTL_MINUTES,
      resendInSeconds: OTP_RESEND_SECONDS,
    };
  }

  /**
   * Comprueba y consume el código vigente. Devuelve el código usado (con su `methodId`) o null.
   * Cada intento fallido cuenta; al quinto, el código deja de servir.
   */
  async consume(userId: string, channel: OtpChannel, purpose: 'login' | 'enroll', code: string): Promise<TwoFactorCode | null> {
    const clean = String(code ?? '').replace(/\s/g, '');
    const row = await this.codes.findOne({
      where: { userId, channel, purpose, consumedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
    });
    if (!row || row.attempts >= OTP_MAX_ATTEMPTS || !/^\d{6}$/.test(clean)) {
      if (row && /^\d{6}$/.test(clean)) await this.codes.increment({ id: row.id }, 'attempts', 1);
      return null;
    }
    const expected = Buffer.from(row.codeHash);
    const actual = Buffer.from(this.hash(userId, clean));
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await this.codes.increment({ id: row.id }, 'attempts', 1);
      return null;
    }
    // Consumo condicional: dos envíos simultáneos del mismo código no pasan ambos.
    const res = await this.codes.update({ id: row.id, consumedAt: IsNull() }, { consumedAt: new Date() });
    return res.affected ? row : null;
  }

  async clear(userId: string) {
    await this.codes.delete({ userId });
  }
}
