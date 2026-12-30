import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

const money = { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : parseFloat(v)) };

/**
 * Plan de pago por cuenta (Básico, Avanzado, Pro...). El precio es mensual en USD; los períodos
 * más largos aplican el descuento configurado en la plataforma. Incluye un límite de usuarios y
 * se pueden comprar usuarios adicionales.
 */
@Entity('subscription_plans')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Identificador estable para el sitio web y los enlaces (basico, avanzado, pro). */
  @Column({ type: 'varchar', length: 40, unique: true })
  key: string;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  description: string;

  /** Beneficios que se muestran en el sitio web y al elegir plan. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  perks: string[];

  /** Precio mensual de la cuenta, en USD. */
  @Column({ name: 'price_usd', type: 'decimal', precision: 10, scale: 2, transformer: money })
  priceUsd: number;

  /** Créditos que recibe la cuenta cada mes. */
  @Column({ name: 'credits_per_month', type: 'int' })
  creditsPerMonth: number;

  /** Usuarios incluidos en el plan. */
  @Column({ name: 'max_users', type: 'int' })
  maxUsers: number;

  /** Precio mensual de cada usuario adicional, en USD. */
  @Column({ name: 'extra_user_price_usd', type: 'decimal', precision: 10, scale: 2, transformer: money })
  extraUserPriceUsd: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  /** Se destaca como "Más popular" en el sitio web. */
  @Column({ name: 'is_popular', type: 'boolean', default: false })
  isPopular: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
