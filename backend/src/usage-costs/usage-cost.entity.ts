import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

const decimal = { to: (v: number | null) => v, from: (v: string | null) => (v == null ? null : parseFloat(v)) };

/**
 * Costo real que le genera a la plataforma cada uso de un servicio externo (hoy, la IA de OpenRouter),
 * atribuido a la cuenta que lo provocó. Sirve para medir el margen por cuenta y por plan.
 *
 * No es un movimiento contable: el gasto de la empresa se registra cuando se paga al proveedor
 * (p. ej. la recarga de OpenRouter). Registrar también el consumo duplicaría el gasto.
 */
@Entity('usage_costs')
@Index(['occurredAt'])
@Index(['tenantId', 'occurredAt'])
@Index(['provider', 'occurredAt'])
export class UsageCost {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** Cuenta que generó el costo (null: uso interno de la plataforma). */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true }) tenantId: string | null;
  /** openrouter (en el futuro: meta_whatsapp, mailgun, twilio...) */
  @Column({ type: 'varchar', length: 30 }) provider: string;
  /** ai | messaging | email | voice */
  @Column({ type: 'varchar', length: 20 }) category: string;
  /** Qué lo generó: flow_ai_conversation, flow_ai_extraction, automation_ai... */
  @Column({ type: 'varchar', length: 50 }) source: string;
  @Column({ type: 'varchar', length: 120, nullable: true }) model: string | null;
  @Column({ name: 'units_in', type: 'int', default: 0 }) unitsIn: number;
  @Column({ name: 'units_out', type: 'int', default: 0 }) unitsOut: number;
  /** Costo en USD informado por el proveedor (o estimado con su lista de precios). */
  @Column({ name: 'cost_usd', type: 'decimal', precision: 14, scale: 8, nullable: true, transformer: decimal }) costUsd: number | null;
  /** true: estimado con la tarifa del modelo porque el proveedor no informó el costo. */
  @Column({ name: 'cost_estimated', type: 'boolean', default: false }) costEstimated: boolean;
  /** Créditos que se le cobraron a la cuenta por este uso (0 si no tenía tarifa). */
  @Column({ name: 'credits_charged', type: 'decimal', precision: 12, scale: 4, default: 0, transformer: decimal }) creditsCharged: number;
  @Column({ name: 'reference_id', type: 'varchar', length: 100, nullable: true }) referenceId: string | null;
  @CreateDateColumn({ name: 'occurred_at', type: 'timestamptz' }) occurredAt: Date;
}
