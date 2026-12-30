import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : parseFloat(v)) };

/** Compra de un paquete de créditos con Mercado Pago. Guarda lo que se cobró aunque el paquete cambie después. */
@Entity('credit_purchases')
@Index(['tenantId', 'createdAt'])
export class CreditPurchase {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'package_id', type: 'uuid' })
  packageId: string;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'int' })
  credits: number;

  @Column({ name: 'credit_type_key', type: 'varchar', length: 40 })
  creditTypeKey: string;

  @Column({ name: 'price_usd', type: 'decimal', precision: 10, scale: 2, transformer: money })
  priceUsd: number;

  @Column({ name: 'amount_cop', type: 'decimal', precision: 14, scale: 2, transformer: money })
  amountCop: number;

  @Column({ name: 'exchange_rate', type: 'decimal', precision: 12, scale: 4, transformer: money })
  exchangeRate: number;

  /** pending | paid | failed | cancelled */
  @Column({ type: 'varchar', length: 20 })
  status: 'pending' | 'paid' | 'failed' | 'cancelled';

  @Column({ name: 'mp_preference_id', type: 'varchar', length: 100, nullable: true })
  mpPreferenceId: string | null;

  @Index()
  @Column({ name: 'mp_payment_id', type: 'varchar', length: 50, nullable: true })
  mpPaymentId: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
