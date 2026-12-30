import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { SubscriptionPlan } from './subscription-plan.entity';
import type { BillingPeriod } from './subscription-pricing';

const money = { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : parseFloat(v)) };

/**
 * Un período pagado (o asignado por un superadmin) de un plan para una cuenta. `pending` = pago
 * iniciado en Mercado Pago y aún no confirmado.
 */
@Entity('tenant_subscriptions')
@Index(['tenantId', 'status'])
export class TenantSubscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'plan_id', type: 'uuid' })
  planId: string;

  @ManyToOne(() => SubscriptionPlan, { eager: true })
  @JoinColumn({ name: 'plan_id' })
  plan: SubscriptionPlan;

  @Column({ type: 'varchar', length: 20 })
  period: BillingPeriod;

  @Column({ type: 'int' })
  months: number;

  @Column({ name: 'extra_users', type: 'int', default: 0 })
  extraUsers: number;

  /** pending | active | expired | replaced (lo reemplazó otro plan) | cancelled | failed */
  @Column({ type: 'varchar', length: 20 })
  status: 'pending' | 'active' | 'expired' | 'replaced' | 'cancelled' | 'failed';

  /** admin = asignado desde el panel; mercadopago = pagado por la cuenta. */
  @Column({ type: 'varchar', length: 20 })
  source: 'admin' | 'mercadopago';

  /** Total del período en USD (con descuento y usuarios adicionales). */
  @Column({ name: 'price_usd', type: 'decimal', precision: 10, scale: 2, transformer: money })
  priceUsd: number;

  /** Lo que se cobró en COP y la tasa usada (solo pagos con Mercado Pago). */
  @Column({ name: 'amount_cop', type: 'decimal', precision: 14, scale: 2, nullable: true, transformer: money })
  amountCop: number | null;

  @Column({ name: 'exchange_rate', type: 'decimal', precision: 12, scale: 4, nullable: true, transformer: money })
  exchangeRate: number | null;

  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  /** Próxima entrega de los créditos del mes. */
  @Column({ name: 'next_credits_at', type: 'timestamptz', nullable: true })
  nextCreditsAt: Date | null;

  @Column({ name: 'mp_preference_id', type: 'varchar', length: 100, nullable: true })
  mpPreferenceId: string | null;

  @Index()
  @Column({ name: 'mp_payment_id', type: 'varchar', length: 50, nullable: true })
  mpPaymentId: string | null;

  /** Si el período lo pagó una renovación automática. */
  @Column({ name: 'auto_renewal_id', type: 'uuid', nullable: true })
  autoRenewalId: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
