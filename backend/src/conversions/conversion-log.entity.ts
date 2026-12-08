import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * Audit log: every conversion dispatch attempt.
 */
@Entity('conversion_logs')
@Index(['tenantId', 'createdAt'])
@Index(['recordId'])
@Index(['adEventId'])
@Index('idx_conversion_logs_contact_event', ['contactEventId'])
// Una conversión se envía una sola vez por regla y plataforma (reintentos actualizan la misma fila).
@Index('uq_conversion_logs_dispatch', ['contactEventId', 'conversionEventId', 'platform'], {
  unique: true,
  where: '"contact_event_id" IS NOT NULL',
})
export class ConversionLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'record_id', type: 'uuid' })
  recordId: string;

  /** Conversión del contacto que originó el envío (null en envíos manuales de prueba). */
  @Column({ name: 'contact_event_id', type: 'uuid', nullable: true })
  contactEventId: string | null;

  /** Toque usado; null si se omitió por no haber toque. */
  @Column({ name: 'ad_event_id', type: 'uuid', nullable: true })
  adEventId: string | null;

  @Column({ name: 'conversion_event_id', type: 'uuid', nullable: true })
  conversionEventId: string | null;

  /** Credenciales usadas; null en anuncios de WhatsApp (se usa el token del canal). */
  @Column({ name: 'ad_platform_id', type: 'uuid', nullable: true })
  adPlatformId: string | null;

  /** ID estable enviado a la plataforma para que deduplique reintentos. */
  @Column({ name: 'event_id', type: 'varchar', length: 150, nullable: true })
  eventId: string | null;

  /** Motivo si se omitió: no_touch | no_platform_connected | no_whatsapp_account. */
  @Column({ name: 'skip_reason', type: 'varchar', length: 40, nullable: true })
  skipReason: string | null;

  /** Intentos de envío realizados. */
  @Column({ type: 'integer', default: 0 })
  attempts: number;

  /** meta | google | tiktok | linkedin | ga4 */
  @Column({ type: 'varchar', length: 20 })
  platform: string;

  /** Event name sent (Purchase, Lead, etc.) */
  @Column({ name: 'event_name', type: 'varchar', length: 100 })
  eventName: string;

  /** queued | success | failed | skipped */
  @Column({ type: 'varchar', length: 20 })
  status: string;

  /** HTTP status code from the platform */
  @Column({ name: 'http_status', type: 'integer', nullable: true })
  httpStatus: number | null;

  /** Response body (for debugging) */
  @Column({ name: 'response_body', type: 'jsonb', nullable: true })
  responseBody: Record<string, any> | null;

  /** Error message if failed */
  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  /** Value sent with the conversion */
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  value: number | null;

  @Column({ type: 'varchar', length: 3, nullable: true })
  currency: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
