import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Concepto de crédito (plan, prueba, regalo, paquete...). Define cómo se comportan los créditos
 * de ese concepto y en qué orden se gastan: primero los de menor `priority`.
 */
@Entity('credit_types')
export class CreditType {
  /** Identificador estable: plan, trial, gift, package o uno creado en el admin. */
  @PrimaryColumn({ type: 'varchar', length: 40 })
  key: string;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  description: string;

  /** Orden de gasto: 1 se gasta primero. */
  @Column({ type: 'int' })
  priority: number;

  /** Se reemplazan en cada entrega mensual del plan (los no usados no se acumulan). Solo el concepto del plan. */
  @Column({ name: 'renews_monthly', type: 'boolean', default: false })
  renewsMonthly: boolean;

  /** Se pierden cuando termina la prueba o el plan. */
  @Column({ name: 'expires_with_plan', type: 'boolean', default: false })
  expiresWithPlan: boolean;

  /** Vencen N días después de entregarse (null = no vencen por tiempo). */
  @Column({ name: 'validity_days', type: 'int', nullable: true })
  validityDays: number | null;

  /** Conceptos del sistema: no se pueden borrar ni cambiar de identificador. */
  @Column({ name: 'is_system', type: 'boolean', default: false })
  isSystem: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
