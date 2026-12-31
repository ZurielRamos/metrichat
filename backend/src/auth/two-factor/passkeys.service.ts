import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { Repository } from 'typeorm';
import { User } from '../../users/user.entity';
import { UserMfaMethod } from './two-factor.entity';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const RP_NAME = 'Metri.chat';

/**
 * Llaves de acceso (WebAuthn / FIDO2): huella, Face ID, Windows Hello, llaves físicas (YubiKey) o
 * llaves sincronizadas en un gestor (iCloud, Google, 1Password). Resisten el phishing: la llave solo
 * responde al dominio real.
 *
 * Configuración: `WEBAUTHN_RP_ID` (dominio, p. ej. app.metri.chat) y `WEBAUTHN_ORIGINS` (orígenes
 * permitidos separados por coma). Por defecto se toman de `FRONTEND_URL`.
 */
@Injectable()
export class PasskeysService {
  private readonly logger = new Logger(PasskeysService.name);

  constructor(
    @InjectRepository(UserMfaMethod) private readonly methods: Repository<UserMfaMethod>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly config: ConfigService,
  ) {}

  private get frontendUrl(): URL {
    return new URL(String(this.config.get('FRONTEND_URL', 'http://localhost:5173')));
  }
  get rpID(): string {
    return String(this.config.get('WEBAUTHN_RP_ID', '') || '').trim() || this.frontendUrl.hostname;
  }
  get origins(): string[] {
    const list = String(this.config.get('WEBAUTHN_ORIGINS', '') || '')
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    return list.length ? list : [this.frontendUrl.origin];
  }

  list(userId: string) {
    return this.methods.find({ where: { userId, type: 'passkey' }, order: { createdAt: 'ASC' } });
  }

  private async saveChallenge(userId: string, kind: 'reg' | 'auth', challenge: string) {
    await this.users.update(userId, { twoFactorWebauthnChallenge: `${kind}:${challenge}`, twoFactorWebauthnExpires: new Date(Date.now() + CHALLENGE_TTL_MS) });
  }

  /** Devuelve y borra el desafío en curso (un solo uso). */
  private async takeChallenge(userId: string, kind: 'reg' | 'auth'): Promise<string> {
    const u = await this.users.findOne({ where: { id: userId }, select: { id: true, twoFactorWebauthnChallenge: true, twoFactorWebauthnExpires: true }, loadEagerRelations: false });
    await this.users.update(userId, { twoFactorWebauthnChallenge: null, twoFactorWebauthnExpires: null });
    const stored = u?.twoFactorWebauthnChallenge ?? '';
    if (!stored.startsWith(`${kind}:`) || !u?.twoFactorWebauthnExpires || u.twoFactorWebauthnExpires.getTime() < Date.now()) {
      throw new BadRequestException('La solicitud de la llave expiró. Intenta de nuevo.');
    }
    return stored.slice(kind.length + 1);
  }

  // ── Registro ────────────────────────────────────────────

  async registrationOptions(user: { id: string; email: string; name: string }) {
    const existing = await this.list(user.id);
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: this.rpID,
      userName: user.email,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      excludeCredentials: existing.filter((m) => m.credentialId).map((m) => ({ id: m.credentialId!, transports: (m.transports ?? undefined) as AuthenticatorTransportFuture[] | undefined })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    });
    await this.saveChallenge(user.id, 'reg', options.challenge);
    return options;
  }

  async register(userId: string, response: RegistrationResponseJSON, label: unknown): Promise<UserMfaMethod> {
    if (!response || typeof response !== 'object') throw new BadRequestException('Respuesta de la llave inválida');
    const expectedChallenge = await this.takeChallenge(userId, 'reg');
    let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origins,
        expectedRPID: this.rpID,
        // Basta la presencia (tocar la llave): algunas llaves físicas no tienen PIN ni huella.
        requireUserVerification: false,
      });
    } catch (err) {
      this.logger.warn(`Registro de llave rechazado para ${userId}: ${(err as Error).message}`);
      throw new BadRequestException('No se pudo verificar la llave de acceso');
    }
    if (!verification.verified) throw new BadRequestException('No se pudo verificar la llave de acceso');
    const info = verification.registrationInfo;
    const name = String(label ?? '').trim().slice(0, 60) || (info.credentialDeviceType === 'multiDevice' ? 'Llave sincronizada' : 'Llave de seguridad');
    return this.methods.save(
      this.methods.create({
        userId,
        type: 'passkey',
        label: name,
        credentialId: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey).toString('base64url'),
        counter: info.credential.counter,
        transports: info.credential.transports ?? null,
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
        verifiedAt: new Date(),
      }),
    );
  }

  // ── Inicio de sesión ────────────────────────────────────

  async authenticationOptions(userId: string) {
    const keys = await this.list(userId);
    if (!keys.length) throw new BadRequestException('No tienes llaves de acceso registradas');
    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials: keys.map((k) => ({ id: k.credentialId!, transports: (k.transports ?? undefined) as AuthenticatorTransportFuture[] | undefined })),
      userVerification: 'preferred',
    });
    await this.saveChallenge(userId, 'auth', options.challenge);
    return options;
  }

  /** true si la llave es del usuario y la firma es válida. Actualiza el contador (detecta clonación). */
  async authenticate(userId: string, response: AuthenticationResponseJSON): Promise<boolean> {
    if (!response || typeof response !== 'object' || typeof response.id !== 'string') return false;
    const expectedChallenge = await this.takeChallenge(userId, 'auth');
    const key = await this.methods.findOne({ where: { userId, type: 'passkey', credentialId: response.id } });
    if (!key?.publicKey) return false;
    try {
      const { verified, authenticationInfo } = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.origins,
        expectedRPID: this.rpID,
        credential: {
          id: key.credentialId!,
          publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')),
          counter: key.counter,
          transports: (key.transports ?? undefined) as AuthenticatorTransportFuture[] | undefined,
        },
        requireUserVerification: false,
      });
      if (!verified) return false;
      await this.methods.update(key.id, { counter: authenticationInfo.newCounter, lastUsedAt: new Date(), backedUp: authenticationInfo.credentialBackedUp });
      return true;
    } catch (err) {
      this.logger.warn(`Llave rechazada para ${userId}: ${(err as Error).message}`);
      return false;
    }
  }
}
