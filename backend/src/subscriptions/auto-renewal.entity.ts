import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { SubscriptionPlan } from './subscription-plan.entity';
import type { BillingPeriod } from './subscription-pricing';

const money = { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : parseFloat(v)) };

/**
 * Renovación automática de un plan: una suscripción de Mercado Pago que cobra a la tarjeta de la
 * persona cada período. Cada cobro aprobado suma un período al plan de la cuenta.
 */
@Entity('plan_auto_renewals')
@Index(['tenantId', 'status'])
export class AutoRenewal {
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

  /** Precio del período en USD, fijo mientras dure la renovación. */
  @Column({ name: 'price_usd', type: 'decimal', precision: 10, scale: 2, transformer: money })
  priceUsd: number;

  /** Monto en COP de los próximos cobros (se ajusta a la TRM antes de cada cobro). */
  @Column({ name: 'amount_cop', type: 'decimal', precision: 14, scale: 2, transformer: money })
  amountCop: number;

  /** pending (falta autorizar la tarjeta) | authorized | paused | cancelled */
  @Column({ type: 'varchar', length: 20 })
  status: 'pending' | 'authorized' | 'paused' | 'cancelled';

  @Index()
  @Column({ name: 'mp_preapproval_id', type: 'varchar', length: 100, nullable: true })
  mpPreapprovalId: string | null;

  @Column({ name: 'next_charge_at', type: 'timestamptz', nullable: true })
  nextChargeAt: Date | null;

  @Column({ name: 'payer_email', type: 'varchar', length: 200 })
  payerEmail: string;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
