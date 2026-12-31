import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { Repository } from 'typeorm';
import { OtpChannel, OtpChannelsService, maskEmail, maskPhone, normalizePhone } from './otp-channels.service';
import { PasskeysService } from './passkeys.service';
import { UserMfaMethod } from './two-factor.entity';
import { TwoFactorService } from './two-factor.service';

/**
 * Alta y baja de métodos: llaves de acceso (método fuerte, sirve también para la primera
 * configuración) y respaldos por correo, WhatsApp o SMS (solo con la verificación ya activa).
 */
@Injectable()
export class TwoFactorMethodsService {
  constructor(
    @InjectRepository(UserMfaMethod) private readonly methods: Repository<UserMfaMethod>,
    private readonly twoFactor: TwoFactorService,
    private readonly passkeys: PasskeysService,
    private readonly otp: OtpChannelsService,
  ) {}

  // ── Llaves de acceso ────────────────────────────────────

  async passkeyRegistrationOptions(userId: string) {
    const u = await this.twoFactor.load(userId);
    if (!TwoFactorService.isRequiredFor(u)) throw new ForbiddenException('La verificación en dos pasos es para usuarios de plataforma');
    return this.passkeys.registrationOptions(u);
  }

  /** Registra la llave. Si es el primer método fuerte, activa la verificación y entrega los códigos de recuperación. */
  async registerPasskey(userId: string, response: RegistrationResponseJSON, label: unknown) {
    const u = await this.twoFactor.load(userId);
    if (!TwoFactorService.isRequiredFor(u)) throw new ForbiddenException('La verificación en dos pasos es para usuarios de plataforma');
    const key = await this.passkeys.register(userId, response, label);
    const recoveryCodes = await this.twoFactor.activate(u, 'passkey');
    return { passkey: { id: key.id, label: key.label }, recoveryCodes };
  }

  async removePasskey(userId: string, id: string) {
    const key = await this.methods.findOne({ where: { id, userId, type: 'passkey' } });
    if (!key) throw new NotFoundException('Llave no encontrada');
    if ((await this.twoFactor.strongCount(userId)) < 2) {
      throw new ConflictException('Es tu único método fuerte: agrega otra llave o la app autenticadora antes de quitarla');
    }
    await this.methods.delete({ id: key.id });
    return { label: key.label };
  }

  // ── Respaldos: correo, WhatsApp y SMS ───────────────────

  /** Agrega el respaldo y envía un código para confirmarlo. */
  async startBackup(userId: string, channel: OtpChannel, phoneInput?: unknown) {
    const u = await this.twoFactor.load(userId);
    if (!u.twoFactorEnabledAt) throw new ConflictException('Primero configura una llave de acceso o la app autenticadora. Correo, WhatsApp y SMS son solo de respaldo.');
    if (!this.otp.available(channel)) throw new BadRequestException(`${channel === 'sms' ? 'El SMS' : channel === 'whatsapp' ? 'WhatsApp' : 'El correo'} aún no está disponible en la plataforma`);
    const phone = channel === 'email' ? null : normalizePhone(phoneInput);

    let method = await this.methods.findOne({ where: { userId, type: channel } });
    if (method?.verifiedAt && (channel === 'email' || method.phone === phone)) throw new ConflictException('Este método ya está activo');
    if (method?.verifiedAt) {
      // Cambio de número: el actual sigue funcionando hasta confirmar el nuevo.
      await this.methods.update(method.id, { pendingPhone: phone });
    } else if (method) {
      await this.methods.update(method.id, { phone, pendingPhone: null });
    } else {
      method = await this.methods.save(this.methods.create({ userId, type: channel, label: { email: 'Correo', whatsapp: 'WhatsApp', sms: 'SMS' }[channel], phone }));
    }
    return this.otp.send({ userId, name: u.name, channel, destination: channel === 'email' ? u.email : phone!, purpose: 'enroll', methodId: method.id });
  }

  async confirmBackup(userId: string, channel: OtpChannel, code: string) {
    const u = await this.twoFactor.load(userId);
    this.twoFactor.assertNotLocked(u);
    const method = await this.methods.findOne({ where: { userId, type: channel } });
    if (!method) throw new BadRequestException('Primero pide el código');
    const used = await this.otp.consume(userId, channel, 'enroll', code);
    if (!used || used.methodId !== method.id) {
      await this.twoFactor.registerFailure(u);
      throw new BadRequestException('El código no es válido');
    }
    const changed = !!method.verifiedAt && !!method.pendingPhone;
    const phone = method.pendingPhone ?? method.phone;
    await this.methods.update(method.id, {
      verifiedAt: new Date(),
      ...(method.pendingPhone ? { phone: method.pendingPhone, pendingPhone: null } : {}),
    });
    return { enabled: true, changed, destination: channel === 'email' ? maskEmail(u.email) : maskPhone(phone!) };
  }

  /** Abandona un cambio de número sin confirmar (el número actual nunca dejó de funcionar). */
  async cancelPhoneChange(userId: string, channel: OtpChannel) {
    await this.methods.update({ userId, type: channel }, { pendingPhone: null });
  }

  async removeBackup(userId: string, channel: OtpChannel) {
    const res = await this.methods.delete({ userId, type: channel });
    if (!res.affected) throw new NotFoundException('Ese respaldo no está activo');
    const u = await this.twoFactor.load(userId);
    if (u.twoFactorPreferred === channel) {
      const { methods } = await this.twoFactor.loginMethods(userId);
      await this.twoFactor.setPreferred(userId, methods.find((m) => m !== 'recovery'));
    }
  }
}
