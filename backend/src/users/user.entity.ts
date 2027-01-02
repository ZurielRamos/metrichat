import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  BeforeInsert,
} from 'typeorm';
import { UserTenant } from './user-tenant.entity';
import { randomBytes } from 'crypto';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', unique: true })
  email: string;

  @Column({ type: 'varchar', select: false })
  password: string;

  @Column({ name: 'is_super_admin', type: 'boolean', default: false })
  isSuperAdmin: boolean;

  /**
   * Rol de PLATAFORMA (equipo interno): platform_owner | platform_finance | platform_support | platform_viewer.
   * Independiente de los roles dentro de un tenant. `isSuperAdmin` se mantiene como equivalente de
   * platform_owner mientras haya rutas que aún lo usan.
   */
  @Column({ name: 'platform_role', type: 'varchar', length: 30, nullable: true })
  platformRole: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  /** true si el usuario fue creado por invitación y aún no ha configurado su contraseña */
  /** Último inicio de sesión completo (con el segundo paso si lo pide). */
  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @Column({ name: 'needs_password_setup', type: 'boolean', default: false })
  needsPasswordSetup: boolean;

  /**
   * true si el usuario se registró por su cuenta y aún no completó el asistente de configuración
   * (empresa, equipo, WhatsApp). Mientras sea true, el login lo lleva a /onboarding.
   */
  @Column({ name: 'needs_onboarding', type: 'boolean', default: false })
  needsOnboarding: boolean;

  @Column({ name: 'avatar_path', type: 'varchar', nullable: true })
  avatarPath: string;

  /** Token fijo para acceso a la API */
  @Column({ name: 'api_token', type: 'varchar', unique: true, nullable: true })
  apiToken: string;

  // === Verificación en dos pasos (obligatoria para usuarios de plataforma) ===

  /** Secreto TOTP cifrado (AES-256-GCM). Nunca se carga salvo que se pida. */
  @Column({ name: 'two_factor_secret', type: 'varchar', length: 200, nullable: true, select: false })
  twoFactorSecret: string | null;

  /** Secreto generado al iniciar la configuración, hasta que la persona confirma un código. */
  @Column({ name: 'two_factor_pending_secret', type: 'varchar', length: 200, nullable: true, select: false })
  twoFactorPendingSecret: string | null;

  @Column({ name: 'two_factor_enabled_at', type: 'timestamptz', nullable: true })
  twoFactorEnabledAt: Date | null;

  /** Huellas SHA-256 de los códigos de recuperación sin usar. */
  @Column({ name: 'two_factor_recovery_codes', type: 'jsonb', nullable: true, select: false })
  twoFactorRecoveryCodes: string[] | null;

  /** Último paso de tiempo TOTP aceptado: impide reusar un código. */
  @Column({ name: 'two_factor_last_step', type: 'bigint', nullable: true, select: false, transformer: { to: (v: number | null) => v, from: (v: string | null) => (v == null ? null : Number(v)) } })
  twoFactorLastStep: number | null;

  @Column({ name: 'two_factor_failed_attempts', type: 'int', default: 0, select: false })
  twoFactorFailedAttempts: number;

  @Column({ name: 'two_factor_locked_until', type: 'timestamptz', nullable: true, select: false })
  twoFactorLockedUntil: Date | null;

  /**
   * Fin del plazo para configurar la verificación en dos pasos. Se fija la primera vez que se necesita
   * (al recibir un rol de plataforma o, para quien ya lo tenía, en su primer ingreso). Al vencer, la
   * sesión pierde los permisos de plataforma hasta configurarla.
   */
  @Column({ name: 'two_factor_grace_until', type: 'timestamptz', nullable: true })
  twoFactorGraceUntil: Date | null;

  /** Método que se ofrece primero al iniciar sesión: totp | passkey | email | whatsapp. */
  @Column({ name: 'two_factor_preferred', type: 'varchar', length: 20, nullable: true })
  twoFactorPreferred: string | null;

  /** Desafío WebAuthn en curso (`reg:` o `auth:` + valor), de un solo uso. */
  @Column({ name: 'two_factor_webauthn_challenge', type: 'varchar', length: 200, nullable: true, select: false })
  twoFactorWebauthnChallenge: string | null;

  @Column({ name: 'two_factor_webauthn_expires', type: 'timestamptz', nullable: true, select: false })
  twoFactorWebauthnExpires: Date | null;

  /** Notification preferences: which notification types are enabled */
  @Column({ name: 'notification_preferences', type: 'jsonb', nullable: true })
  notificationPreferences: Record<string, boolean> | null;

  @OneToMany(() => UserTenant, (ut) => ut.user, { eager: true })
  tenantRoles: UserTenant[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @BeforeInsert()
  generateApiToken() {
    if (!this.apiToken) {
      this.apiToken = randomBytes(32).toString('hex');
    }
  }
}
