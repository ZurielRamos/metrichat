import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../../users/user.entity';

const bigint = { to: (v: number | null) => v, from: (v: string | null) => (v == null ? null : Number(v)) };

/** Métodos fuertes (resisten el robo de un solo canal) y de respaldo. */
export type MfaMethodType = 'totp' | 'passkey' | 'email' | 'whatsapp' | 'sms';
export const STRONG_METHODS: MfaMethodType[] = ['totp', 'passkey'];
export const BACKUP_METHODS: MfaMethodType[] = ['email', 'whatsapp', 'sms'];

/**
 * Métodos de verificación registrados por una persona, además de la app autenticadora (que vive en
 * `users.two_factor_secret`): llaves de acceso (WebAuthn) y respaldos por correo o WhatsApp.
 */
@Entity('user_mfa_methods')
@Index(['userId', 'type'])
export class UserMfaMethod {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  /** passkey | email | whatsapp | sms */
  @Column({ type: 'varchar', length: 20 }) type: Exclude<MfaMethodType, 'totp'>;
  /** Nombre que la persona le da (p. ej. "MacBook", "YubiKey"). */
  @Column({ type: 'varchar', length: 60 }) label: string;

  // ── Llave de acceso ──
  @Index({ unique: true, where: '"credential_id" IS NOT NULL' })
  @Column({ name: 'credential_id', type: 'varchar', length: 512, nullable: true }) credentialId: string | null;
  /** Clave pública COSE en base64url. */
  @Column({ name: 'public_key', type: 'text', nullable: true }) publicKey: string | null;
  @Column({ type: 'bigint', default: 0, transformer: bigint }) counter: number;
  @Column({ type: 'jsonb', nullable: true }) transports: string[] | null;
  /** singleDevice | multiDevice (sincronizada en iCloud, Google, 1Password...). */
  @Column({ name: 'device_type', type: 'varchar', length: 20, nullable: true }) deviceType: string | null;
  @Column({ name: 'backed_up', type: 'boolean', default: false }) backedUp: boolean;

  // ── WhatsApp y SMS ──
  /** Número en formato E.164 (+573001234567). */
  @Column({ type: 'varchar', length: 20, nullable: true }) phone: string | null;
  /**
   * Número nuevo en proceso de cambio. El número actual sigue activo hasta que se confirme el código
   * enviado a este; así un cambio a medias nunca deja a la persona sin el respaldo.
   */
  @Column({ name: 'pending_phone', type: 'varchar', length: 20, nullable: true }) pendingPhone: string | null;

  /** Se confirmó (correo y WhatsApp quedan pendientes hasta escribir el código enviado). */
  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true }) verifiedAt: Date | null;
  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true }) lastUsedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

/** Código de un solo uso enviado por correo, WhatsApp o SMS. Solo se guarda su huella. */
@Entity('two_factor_codes')
@Index(['userId', 'channel', 'createdAt'])
export class TwoFactorCode {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'user_id', type: 'uuid' }) userId: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
  @Column({ type: 'varchar', length: 20 }) channel: 'email' | 'whatsapp' | 'sms';
  /** login: segundo paso. enroll: confirmar un método nuevo (va con `methodId`). */
  @Column({ type: 'varchar', length: 10 }) purpose: 'login' | 'enroll';
  @Column({ name: 'method_id', type: 'uuid', nullable: true }) methodId: string | null;
  @Column({ name: 'code_hash', type: 'varchar', length: 64 }) codeHash: string;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt: Date;
  @Column({ type: 'int', default: 0 }) attempts: number;
  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true }) consumedAt: Date | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}
