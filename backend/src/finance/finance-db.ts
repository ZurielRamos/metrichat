import { DataSource } from 'typeorm';

/**
 * Garantías del libro de movimientos que viven en la base de datos, para que no dependan de que cada
 * ruta del código las respete. Es idempotente: se ejecuta al iniciar y desde la migración 020.
 *
 *  - Los movimientos no se borran.
 *  - Solo cambian: estado (pending → posted | cancelled), fecha de pago, comprobante, descripción,
 *    metadata y `reversed_by_entry_id` (una sola vez). Todo lo demás es inmutable.
 *  - Un movimiento confirmado no entra a un período cerrado (al crearse ni al confirmarse).
 *  - Un período solo puede tener un cierre vigente.
 */
export async function ensureFinanceDbGuards(ds: DataSource): Promise<void> {
  await ds.query(`CREATE SEQUENCE IF NOT EXISTS finance_entry_seq`);

  await ds.query(`
    CREATE OR REPLACE FUNCTION finance_entries_guard() RETURNS trigger AS $fn$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Los movimientos no se pueden eliminar: registra un reverso' USING ERRCODE = 'P0001';
      END IF;

      IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'posted' AND EXISTS (
          SELECT 1 FROM finance_period_closes c
          WHERE c.period = to_char(NEW.accrual_date, 'YYYY-MM') AND c.reopened_at IS NULL
        ) THEN
          RAISE EXCEPTION 'El período % está cerrado', to_char(NEW.accrual_date, 'YYYY-MM') USING ERRCODE = 'P0001';
        END IF;
        RETURN NEW;
      END IF;

      IF NEW.id IS DISTINCT FROM OLD.id
        OR NEW.entry_number IS DISTINCT FROM OLD.entry_number
        OR NEW.kind IS DISTINCT FROM OLD.kind
        OR NEW.category_id IS DISTINCT FROM OLD.category_id
        OR NEW.vendor_id IS DISTINCT FROM OLD.vendor_id
        OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
        OR NEW.accrual_date IS DISTINCT FROM OLD.accrual_date
        OR NEW.currency IS DISTINCT FROM OLD.currency
        OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor
        OR NEW.tax_amount_minor IS DISTINCT FROM OLD.tax_amount_minor
        OR NEW.withholding_minor IS DISTINCT FROM OLD.withholding_minor
        OR NEW.fee_amount_minor IS DISTINCT FROM OLD.fee_amount_minor
        OR NEW.fx_rate IS DISTINCT FROM OLD.fx_rate
        OR NEW.fx_source IS DISTINCT FROM OLD.fx_source
        OR NEW.fx_date IS DISTINCT FROM OLD.fx_date
        OR NEW.amount_base_minor IS DISTINCT FROM OLD.amount_base_minor
        OR NEW.source IS DISTINCT FROM OLD.source
        OR NEW.external_provider IS DISTINCT FROM OLD.external_provider
        OR NEW.external_ref IS DISTINCT FROM OLD.external_ref
        OR NEW.document_type IS DISTINCT FROM OLD.document_type
        OR NEW.document_number IS DISTINCT FROM OLD.document_number
        OR NEW.reverses_entry_id IS DISTINCT FROM OLD.reverses_entry_id
        OR NEW.recurring_rule_id IS DISTINCT FROM OLD.recurring_rule_id
        OR NEW.created_by IS DISTINCT FROM OLD.created_by
        OR NEW.created_at IS DISTINCT FROM OLD.created_at
      THEN
        RAISE EXCEPTION 'Los datos contables de un movimiento no se pueden modificar: registra un reverso' USING ERRCODE = 'P0001';
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status AND NOT (OLD.status = 'pending' AND NEW.status IN ('posted', 'cancelled')) THEN
        RAISE EXCEPTION 'Transición de estado no permitida: % a %', OLD.status, NEW.status USING ERRCODE = 'P0001';
      END IF;

      IF OLD.reversed_by_entry_id IS NOT NULL AND NEW.reversed_by_entry_id IS DISTINCT FROM OLD.reversed_by_entry_id THEN
        RAISE EXCEPTION 'El movimiento ya fue anulado' USING ERRCODE = 'P0001';
      END IF;

      IF NEW.status = 'posted' AND OLD.status = 'pending' AND EXISTS (
        SELECT 1 FROM finance_period_closes c
        WHERE c.period = to_char(NEW.accrual_date, 'YYYY-MM') AND c.reopened_at IS NULL
      ) THEN
        RAISE EXCEPTION 'El período % está cerrado', to_char(NEW.accrual_date, 'YYYY-MM') USING ERRCODE = 'P0001';
      END IF;

      RETURN NEW;
    END;
    $fn$ LANGUAGE plpgsql
  `);
  await ds.query(`DROP TRIGGER IF EXISTS trg_finance_entries_guard ON finance_entries`);
  await ds.query(`
    CREATE TRIGGER trg_finance_entries_guard
    BEFORE INSERT OR UPDATE OR DELETE ON finance_entries
    FOR EACH ROW EXECUTE FUNCTION finance_entries_guard()
  `);
  // Impide TRUNCATE accidental del libro.
  await ds.query(`
    CREATE OR REPLACE FUNCTION finance_entries_no_truncate() RETURNS trigger AS $fn$
    BEGIN
      RAISE EXCEPTION 'El libro de movimientos no se puede vaciar' USING ERRCODE = 'P0001';
    END;
    $fn$ LANGUAGE plpgsql
  `);
  await ds.query(`DROP TRIGGER IF EXISTS trg_finance_entries_no_truncate ON finance_entries`);
  await ds.query(`
    CREATE TRIGGER trg_finance_entries_no_truncate
    BEFORE TRUNCATE ON finance_entries
    FOR EACH STATEMENT EXECUTE FUNCTION finance_entries_no_truncate()
  `);

  await ds.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_finance_period_closes_open
    ON finance_period_closes (period) WHERE reopened_at IS NULL
  `);
}

/** Mensaje de una excepción lanzada por los triggers del libro (código P0001), o null. */
export function financeDbError(err: unknown): string | null {
  const e = err as { code?: string; driverError?: { code?: string; message?: string }; message?: string };
  const code = e?.driverError?.code ?? e?.code;
  if (code !== 'P0001') return null;
  return e?.driverError?.message ?? e?.message ?? 'Operación no permitida';
}
