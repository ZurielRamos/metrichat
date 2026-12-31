import { DataSource } from 'typeorm';
import { ensureFinanceDbGuards } from '../finance/finance-db';

/**
 * Libro de movimientos: las tablas las crea TypeORM (`synchronize`); esta migración instala las
 * garantías de la base de datos (inmutabilidad, períodos cerrados, secuencia de números). La API
 * también las instala al iniciar. Requiere que las tablas `finance_*` ya existan.
 */
export async function addFinanceLedger(ds: DataSource): Promise<void> {
  await ensureFinanceDbGuards(ds);
  console.log('[020] Garantías del libro de movimientos instaladas');
}
