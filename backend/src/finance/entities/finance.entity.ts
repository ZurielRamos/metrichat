import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** bigint de Postgres llega como string; los montos caben de sobra en un number (< 9e15). */
const bigint = { to: (v: number | null) => v, from: (v: string | null) => (v == null ? null : Number(v)) };
const rate = { to: (v: number | null) => v, from: (v: string | null) => (v == null ? null : parseFloat(v)) };

export type FinanceKind = 'income' | 'expense';
export type EntryStatus = 'pending' | 'posted' | 'cancelled';
export type EntrySource = 'manual' | 'payment_provider' | 'recurring' | 'system';

@Entity('finance_categories')
export class FinanceCategory {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'parent_id', type: 'uuid', nullable: true }) parentId: string | null;
  /** Código estable, p. ej. 'income.subscriptions'. */
  @Index({ unique: true }) @Column({ type: 'varchar', length: 80 }) code: string;
  @Column({ type: 'varchar', length: 120 }) name: string;
  @Column({ type: 'varchar', length: 10 }) kind: FinanceKind;
  /** Las categorías del sistema no se pueden desactivar (el código las usa). */
  @Column({ name: 'is_system', type: 'boolean', default: false }) isSystem: boolean;
  @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
  @Column({ name: 'sort_order', type: 'int', default: 0 }) sortOrder: number;
  /** Cuenta del plan de cuentas (PUC) para la exportación contable. La define el contador. */
  @Column({ name: 'account_code', type: 'varchar', length: 20, nullable: true }) accountCode: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

/** Cada exportación contable generada, para saber qué se entregó al contador y si cambió después. */
@Entity('finance_exports')
@Index(['createdAt'])
export class FinanceExport {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'from_date', type: 'date' }) fromDate: string;
  @Column({ name: 'to_date', type: 'date' }) toDate: string;
  @Column({ type: 'varchar', length: 20 }) format: string;
  @Column({ name: 'entries_count', type: 'int' }) entriesCount: number;
  @Column({ name: 'lines_count', type: 'int' }) linesCount: number;
  @Column({ name: 'total_debit_minor', type: 'bigint', transformer: bigint }) totalDebitMinor: number;
  /** Huella del contenido contable: si un nuevo export del mismo rango da otra huella, algo cambió. */
  @Column({ type: 'varchar', length: 64 }) fingerprint: string;
  /** Todos los meses del rango estaban cerrados al exportar. */
  @Column({ name: 'all_closed', type: 'boolean' }) allClosed: boolean;
  @Column({ name: 'created_by', type: 'uuid' }) createdBy: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity('finance_vendors')
export class FinanceVendor {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 160 }) name: string;
  /** supplier | customer | payment_provider | tax_authority */
  @Column({ type: 'varchar', length: 30, default: 'supplier' }) kind: string;
  @Column({ type: 'varchar', length: 2, nullable: true }) country: string | null;
  @Column({ name: 'tax_id_type', type: 'varchar', length: 20, nullable: true }) taxIdType: string | null;
  @Column({ name: 'tax_id', type: 'varchar', length: 40, nullable: true }) taxId: string | null;
  @Column({ type: 'varchar', length: 160, nullable: true }) email: string | null;
  @Column({ type: 'text', nullable: true }) notes: string | null;
  @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

/**
 * Libro de movimientos. Es de solo agregar: la base de datos impide borrar y cambiar los campos
 * contables (ver `finance-db.ts`). Una corrección se hace con un movimiento de reverso.
 */
@Entity('finance_entries')
@Index(['accrualDate'])
@Index(['kind', 'accrualDate'])
@Index(['categoryId', 'accrualDate'])
@Index(['tenantId', 'accrualDate'])
@Index('uq_finance_entries_external', ['source', 'externalProvider', 'externalRef'], { unique: true, where: '"external_ref" IS NOT NULL' })
export class FinanceEntry {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** MOV-2026-000123 */
  @Index({ unique: true }) @Column({ name: 'entry_number', type: 'varchar', length: 24 }) entryNumber: string;
  @Column({ type: 'varchar', length: 10 }) kind: FinanceKind;
  @Column({ name: 'category_id', type: 'uuid' }) categoryId: string;
  @Column({ name: 'vendor_id', type: 'uuid', nullable: true }) vendorId: string | null;
  /** Cuenta (cliente) a la que se atribuye el ingreso o costo. */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true }) tenantId: string | null;
  @Column({ type: 'varchar', length: 12 }) status: EntryStatus;
  @Column({ name: 'accrual_date', type: 'date' }) accrualDate: string;
  @Column({ name: 'paid_date', type: 'date', nullable: true }) paidDate: string | null;
  @Column({ type: 'varchar', length: 3 }) currency: string;
  /** Monto bruto en la moneda original, unidad menor. */
  @Column({ name: 'amount_minor', type: 'bigint', transformer: bigint }) amountMinor: number;
  @Column({ name: 'tax_amount_minor', type: 'bigint', nullable: true, transformer: bigint }) taxAmountMinor: number | null;
  @Column({ name: 'withholding_minor', type: 'bigint', nullable: true, transformer: bigint }) withholdingMinor: number | null;
  /** Comisión de la pasarela (informativa; el gasto de la comisión es su propio movimiento). */
  @Column({ name: 'fee_amount_minor', type: 'bigint', nullable: true, transformer: bigint }) feeAmountMinor: number | null;
  /** 1 {currency} = fx_rate COP */
  @Column({ name: 'fx_rate', type: 'decimal', precision: 18, scale: 8, transformer: rate }) fxRate: number;
  @Column({ name: 'fx_source', type: 'varchar', length: 20 }) fxSource: string;
  @Column({ name: 'fx_date', type: 'date' }) fxDate: string;
  /** Equivalente en COP, unidad menor. Se fija al registrar y no cambia. */
  @Column({ name: 'amount_base_minor', type: 'bigint', transformer: bigint }) amountBaseMinor: number;
  @Column({ type: 'varchar', length: 20 }) source: EntrySource;
  @Column({ name: 'external_provider', type: 'varchar', length: 30, nullable: true }) externalProvider: string | null;
  @Column({ name: 'external_ref', type: 'varchar', length: 120, nullable: true }) externalRef: string | null;
  @Column({ name: 'document_type', type: 'varchar', length: 30, nullable: true }) documentType: string | null;
  @Column({ name: 'document_number', type: 'varchar', length: 60, nullable: true }) documentNumber: string | null;
  /** Clave del comprobante en el almacenamiento privado (no es una URL pública). */
  @Column({ name: 'document_key', type: 'varchar', length: 500, nullable: true }) documentKey: string | null;
  @Column({ name: 'document_name', type: 'varchar', length: 200, nullable: true }) documentName: string | null;
  @Column({ name: 'document_mime', type: 'varchar', length: 100, nullable: true }) documentMime: string | null;
  /** Si no es null, este movimiento anula (resta) al indicado. */
  @Column({ name: 'reverses_entry_id', type: 'uuid', nullable: true }) reversesEntryId: string | null;
  /** Se completa una sola vez cuando otro movimiento anula a este. */
  @Column({ name: 'reversed_by_entry_id', type: 'uuid', nullable: true }) reversedByEntryId: string | null;
  @Column({ name: 'recurring_rule_id', type: 'uuid', nullable: true }) recurringRuleId: string | null;
  @Column({ type: 'text', nullable: true }) description: string | null;
  @Column({ type: 'jsonb', nullable: true }) metadata: Record<string, unknown> | null;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

@Entity('finance_recurring_rules')
export class FinanceRecurringRule {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'varchar', length: 160 }) name: string;
  @Column({ type: 'varchar', length: 10 }) kind: FinanceKind;
  @Column({ name: 'category_id', type: 'uuid' }) categoryId: string;
  @Column({ name: 'vendor_id', type: 'uuid', nullable: true }) vendorId: string | null;
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true }) tenantId: string | null;
  @Column({ type: 'varchar', length: 3 }) currency: string;
  @Column({ name: 'amount_minor', type: 'bigint', transformer: bigint }) amountMinor: number;
  @Column({ type: 'varchar', length: 12 }) frequency: 'monthly' | 'quarterly' | 'yearly';
  @Column({ name: 'day_of_month', type: 'int' }) dayOfMonth: number;
  @Column({ name: 'next_run_date', type: 'date' }) nextRunDate: string;
  @Column({ name: 'end_date', type: 'date', nullable: true }) endDate: string | null;
  /** true: el movimiento nace confirmado. false: queda pendiente de pago/cobro. */
  @Column({ name: 'auto_post', type: 'boolean', default: false }) autoPost: boolean;
  @Column({ name: 'is_active', type: 'boolean', default: true }) isActive: boolean;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt: Date;
}

@Entity('finance_period_closes')
@Index(['period'])
export class FinancePeriodClose {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** 'YYYY-MM' */
  @Column({ type: 'varchar', length: 7 }) period: string;
  @Column({ name: 'closed_by', type: 'uuid' }) closedBy: string;
  @CreateDateColumn({ name: 'closed_at', type: 'timestamptz' }) closedAt: Date;
  @Column({ type: 'text', nullable: true }) note: string | null;
  @Column({ name: 'reopened_by', type: 'uuid', nullable: true }) reopenedBy: string | null;
  @Column({ name: 'reopened_at', type: 'timestamptz', nullable: true }) reopenedAt: Date | null;
  @Column({ name: 'reopen_reason', type: 'text', nullable: true }) reopenReason: string | null;
}

@Entity('fx_rates')
@Index(['fromCurrency', 'toCurrency', 'rateDate'], { unique: true })
export class FxRate {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ name: 'from_currency', type: 'varchar', length: 3 }) fromCurrency: string;
  @Column({ name: 'to_currency', type: 'varchar', length: 3 }) toCurrency: string;
  @Column({ name: 'rate_date', type: 'date' }) rateDate: string;
  @Column({ type: 'decimal', precision: 18, scale: 8, transformer: rate }) rate: number;
  @Column({ type: 'varchar', length: 30 }) source: string;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt: Date;
}

export const FINANCE_ENTITIES = [FinanceCategory, FinanceVendor, FinanceEntry, FinanceRecurringRule, FinancePeriodClose, FxRate, FinanceExport];
