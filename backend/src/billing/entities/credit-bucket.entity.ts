import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

const num = { to: (v: number) => v, from: (v: string) => parseFloat(v) };

/**
 * Lote de créditos de una cuenta: una entrega de un concepto (los del plan de este mes, un
 * paquete comprado, un regalo). El saldo de la cuenta es la suma de sus lotes vigentes.
 */
@Entity('credit_buckets')
@Index(['tenantId', 'typeKey'])
export class CreditBucket {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'type_key', type: 'varchar', length: 40 })
  typeKey: string;

  /** Créditos entregados en este lote. */
  @Column({ type: 'decimal', precision: 12, scale: 4, transformer: num })
  granted: number;

  /** Lo que queda por gastar. */
  @Column({ type: 'decimal', precision: 12, scale: 4, transformer: num })
  remaining: number;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  /** Origen: id de la compra, de la suscripción, etc. */
  @Column({ name: 'reference_id', type: 'varchar', length: 100, nullable: true })
  referenceId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
