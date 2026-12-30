import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Una fila por cuenta que empezó con la prueba gratis. Guarda lo que la persona contó al
 * registrarse (sirve para el seguimiento comercial) y los hitos de la prueba.
 * El estado que hace cumplir los límites vive en `tenants.plan_status` / `tenants.trial_ends_at`.
 */
@Entity('tenant_trials')
export class TenantTrial {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'owner_user_id', type: 'uuid' })
  ownerUserId: string;

  /** Cuando terminó el asistente y se creó la cuenta. */
  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  /** Cuando conectó su primer canal: desde aquí corren los días de la prueba. */
  @Column({ name: 'activated_at', type: 'timestamptz', nullable: true })
  activatedAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz' })
  endsAt: Date;

  @Column({ name: 'credits_granted', type: 'int', default: 0 })
  creditsGranted: number;

  @Column({ name: 'company_name', type: 'varchar', length: 100 })
  companyName: string;

  @Column({ name: 'team_size', type: 'varchar', length: 10 })
  teamSize: string;

  @Column({ name: 'owner_role', type: 'varchar', length: 20 })
  ownerRole: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  website: string | null;

  /** WhatsApp de contacto en formato internacional. Un número = una sola prueba. */
  @Index()
  @Column({ type: 'varchar', length: 20 })
  phone: string;

  /** Todavía no se verifica con un código por WhatsApp. */
  @Column({ name: 'phone_verified', type: 'boolean', default: false })
  phoneVerified: boolean;

  /** Parámetros de campaña de origen (utm_*, ref). */
  @Column({ type: 'jsonb', nullable: true })
  source: Record<string, string> | null;

  @Column({ name: 'expired_at', type: 'timestamptz', nullable: true })
  expiredAt: Date | null;

  @Column({ name: 'converted_at', type: 'timestamptz', nullable: true })
  convertedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
