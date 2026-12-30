import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : parseFloat(v)) };

/** Paquete de créditos adicionales que una cuenta puede comprar (se configura en el admin). */
@Entity('credit_packages')
export class CreditPackage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'int' })
  credits: number;

  @Column({ name: 'price_usd', type: 'decimal', precision: 10, scale: 2, transformer: money })
  priceUsd: number;

  /** Concepto con el que llegan los créditos (por defecto, "package": se mantienen de un mes a otro). */
  @Column({ name: 'credit_type_key', type: 'varchar', length: 40, default: 'package' })
  creditTypeKey: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
