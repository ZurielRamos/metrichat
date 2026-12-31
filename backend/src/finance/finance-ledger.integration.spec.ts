/**
 * Libro de movimientos sobre un PostgreSQL real (la tasa de cambio, simulada).
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest finance-ledger.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { FinanceCatalogService } from './finance-catalog.service';
import { FinanceFxService } from './finance-fx.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinanceRecurringService } from './finance-recurring.service';
import { FinanceReportsService } from './finance-reports.service';
import { FinanceCategory, FinanceEntry, FinancePeriodClose, FinanceRecurringRule, FinanceVendor, FxRate } from './entities/finance.entity';

const suite = testDbEnabled ? describe : describe.skip;
const actor = { id: '00000000-0000-4000-8000-000000000001', email: 'fin@metrichat.co' };

suite('Libro de movimientos (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let catalog: FinanceCatalogService;
  let ledger: FinanceLedgerService;
  let reports: FinanceReportsService;
  let recurring: FinanceRecurringService;
  let audit: { log: jest.Mock };
  let cat: Record<string, FinanceCategory>;

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    // El libro no se puede vaciar (trigger): se quita el trigger solo para limpiar entre pruebas.
    await ds.query('DROP TRIGGER IF EXISTS trg_finance_entries_guard ON finance_entries');
    await ds.query('DROP TRIGGER IF EXISTS trg_finance_entries_no_truncate ON finance_entries');
    await ds.query('TRUNCATE TABLE finance_entries, finance_recurring_rules, finance_period_closes, finance_vendors, finance_categories, fx_rates, tenants RESTART IDENTITY CASCADE');
    await ds.query('DROP SEQUENCE IF EXISTS finance_entry_seq');
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    catalog = new FinanceCatalogService(ds.getRepository(FinanceCategory), ds.getRepository(FinanceVendor), ds, audit as any);
    await catalog.onModuleInit();
    const fx = new FinanceFxService(ds.getRepository(FxRate), { usdToCop: async () => ({ copPerUsd: 4000, source: 'trm', asOf: '2026-12-30' }) } as any);
    ledger = new FinanceLedgerService(
      ds.getRepository(FinanceEntry), ds.getRepository(FinancePeriodClose), ds.getRepository(Tenant), ds, catalog, fx, audit as any,
      { isEnabled: () => false } as any,
    );
    reports = new FinanceReportsService(ds);
    recurring = new FinanceRecurringService(ds.getRepository(FinanceRecurringRule), catalog, ledger, audit as any);
    cat = Object.fromEntries((await catalog.listCategories()).map((c) => [c.code, c]));
  });

  const income = (extra: Record<string, unknown> = {}) =>
    ledger.create({ kind: 'income', categoryId: cat['income.subscriptions'].id, amount: 100000, accrualDate: '2026-03-10', ...extra }, actor);
  const expense = (extra: Record<string, unknown> = {}) =>
    ledger.create({ kind: 'expense', categoryId: cat['expense.infrastructure'].id, amount: 30000, accrualDate: '2026-03-12', ...extra }, actor);

  it('siembra las categorías del sistema una sola vez', async () => {
    await catalog.onModuleInit();
    const all = await catalog.listCategories();
    expect(all.filter((c) => c.code === 'income.subscriptions')).toHaveLength(1);
    expect(all.find((c) => c.code === 'expense.ai_apis')?.parentId).toBe(cat['expense'].id);
  });

  it('registra con número consecutivo, centavos y equivalente en COP', async () => {
    const a = await income();
    const b = await ledger.create({ kind: 'expense', categoryId: cat['expense.ai_apis'].id, amount: 12.5, currency: 'USD', accrualDate: '2026-12-30' }, actor);
    expect(a.entryNumber).toBe('MOV-2026-000001');
    expect(b.entryNumber).toBe('MOV-2026-000002');
    expect(a.amountMinor).toBe(10000000);
    expect(b).toMatchObject({ amountMinor: 1250, fxRate: 4000, fxSource: 'trm', amountBaseMinor: 5000000 });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'finance.entry.create', adminEmail: actor.email }));
  });

  it('valida tipo de categoría, subcategoría y montos', async () => {
    await expect(ledger.create({ kind: 'income', categoryId: cat['expense.tools'].id, amount: 1 }, actor)).rejects.toThrow(/egresos/);
    await expect(ledger.create({ kind: 'income', categoryId: cat['income'].id, amount: 1 }, actor)).rejects.toThrow(/subcategoría/);
    await expect(income({ amount: -5 })).rejects.toThrow(/mayor que cero/);
    await expect(income({ accrualDate: '2026-02-30' })).rejects.toThrow(/inválida/);
    await expect(ledger.create({ kind: 'expense', categoryId: cat['expense.tools'].id, amount: 10, currency: 'EUR', accrualDate: '2026-03-01' }, actor)).rejects.toThrow(/manualmente/);
    const eur = await ledger.create({ kind: 'expense', categoryId: cat['expense.tools'].id, amount: 10, currency: 'EUR', fxRate: 4500, accrualDate: '2026-03-01' }, actor);
    expect(eur).toMatchObject({ fxSource: 'manual', amountBaseMinor: 4500000 });
  });

  it('la base de datos impide borrar o cambiar datos contables', async () => {
    const e = await income();
    await expect(ds.query('DELETE FROM finance_entries WHERE id = $1', [e.id])).rejects.toThrow(/no se pueden eliminar/);
    await expect(ds.query('UPDATE finance_entries SET amount_minor = 1 WHERE id = $1', [e.id])).rejects.toThrow(/no se pueden modificar/);
    await expect(ds.query(`UPDATE finance_entries SET status = 'pending' WHERE id = $1`, [e.id])).rejects.toThrow(/Transición/);
    await expect(ds.query('TRUNCATE finance_entries')).rejects.toThrow(/vaciar/);
    await ds.query(`UPDATE finance_entries SET description = 'nota' WHERE id = $1`, [e.id]);
  });

  it('anula con un reverso que resta en los reportes, una sola vez', async () => {
    const e = await income();
    await expense();
    const r = await ledger.reverse(e.id, { reason: 'Cobro duplicado', date: '2026-03-20' }, actor);
    expect(r).toMatchObject({ reversesEntryId: e.id, amountBaseMinor: e.amountBaseMinor, status: 'posted' });
    expect((await ledger.get(e.id)).reversedByEntryId).toBe(r.id);
    await expect(ledger.reverse(e.id, { reason: 'otra vez', date: '2026-03-21' }, actor)).rejects.toThrow(/ya fue anulado/);
    await expect(ledger.reverse(r.id, { reason: 'x', date: '2026-03-21' }, actor)).rejects.toThrow(/reverso no se puede anular/);

    const s = await reports.summary('2026-03-01', '2026-03-31');
    expect(s).toMatchObject({ incomeMinor: 0, expenseMinor: 3000000, netMinor: -3000000 });
  });

  it('pendientes: no cuentan en resultados, se confirman o cancelan', async () => {
    const p = await expense({ status: 'pending' });
    let s = await reports.summary('2026-03-01', '2026-03-31');
    expect(s.expenseMinor).toBe(0);
    expect(s.pending.payableMinor).toBe(3000000);
    await ledger.post(p.id, { paidDate: '2026-04-02' }, actor);
    s = await reports.summary('2026-03-01', '2026-03-31');
    expect(s.expenseMinor).toBe(3000000);
    const flow = await reports.cashflow('2026-03-01', '2026-04-30');
    expect(flow).toEqual([expect.objectContaining({ period: '2026-04', outMinor: 3000000 })]);

    const c = await expense({ status: 'pending' });
    await expect(ledger.cancel(c.id, {}, actor)).rejects.toThrow(/motivo/);
    await ledger.cancel(c.id, { reason: 'No se contrató' }, actor);
    await expect(ledger.post(c.id, {}, actor)).rejects.toThrow(/pendientes/);
  });

  it('un período cerrado no admite movimientos hasta reabrirlo', async () => {
    await income();
    const pending = await expense({ status: 'pending' });
    await expect(ledger.closePeriod('2026-03', {}, actor)).rejects.toThrow(/pendiente/);
    await ledger.cancel(pending.id, { reason: 'x' }, actor);
    await ledger.closePeriod('2026-03', { note: 'Cierre marzo' }, actor);
    await expect(ledger.closePeriod('2026-03', {}, actor)).rejects.toThrow(/ya está cerrado/);
    await expect(income({ accrualDate: '2026-03-31' })).rejects.toThrow(/cerrado/);
    // También la base de datos lo impide, aunque se salte el servicio.
    await expect(
      ds.query(
        `INSERT INTO finance_entries (entry_number, kind, category_id, status, accrual_date, currency, amount_minor, fx_rate, fx_source, fx_date, amount_base_minor, source)
         VALUES ('X-1', 'income', $1, 'posted', '2026-03-15', 'COP', 1, 1, 'base', '2026-03-15', 1, 'manual')`,
        [cat['income.other'].id],
      ),
    ).rejects.toThrow(/cerrado/);
    await expect(ledger.reopenPeriod('2026-03', {}, actor)).rejects.toThrow(/motivo/);
    await ledger.reopenPeriod('2026-03', { reason: 'Factura tardía' }, actor);
    await expect(income({ accrualDate: '2026-03-31' })).resolves.toBeDefined();
    await expect(ledger.closePeriod('2999-01', {}, actor)).rejects.toThrow(/terminados/);
  });

  it('los movimientos automáticos no se duplican', async () => {
    const origin = { source: 'payment_provider' as const, externalProvider: 'mercadopago', externalRef: 'pay-1' };
    const a = await ledger.create({ kind: 'income', categoryId: cat['income.credit_packages'].id, amount: 50000, accrualDate: '2026-03-01' }, null, origin);
    const b = await ledger.create({ kind: 'income', categoryId: cat['income.credit_packages'].id, amount: 50000, accrualDate: '2026-03-01' }, null, origin);
    expect(b.id).toBe(a.id);
    expect(await ds.getRepository(FinanceEntry).count()).toBe(1);
  });

  it('genera los recurrentes vencidos una sola vez y avanza la fecha', async () => {
    const vendor = await catalog.createVendor({ name: 'Hetzner', kind: 'supplier', country: 'de' }, actor);
    expect(vendor.country).toBe('DE');
    const rule = await recurring.create(
      { name: 'Servidor', kind: 'expense', categoryId: cat['expense.infrastructure'].id, vendorId: vendor.id, amount: 200000, frequency: 'monthly', startDate: '2026-01-31' },
      actor,
    );
    expect((await recurring.runDue('2026-03-31')).generated).toBe(3);
    expect((await recurring.runDue('2026-03-31')).generated).toBe(0);
    const entries = await ds.getRepository(FinanceEntry).find({ order: { accrualDate: 'ASC' } });
    expect(entries.map((e) => [e.accrualDate, e.status])).toEqual([['2026-01-31', 'pending'], ['2026-02-28', 'pending'], ['2026-03-31', 'pending']]);
    expect((await ds.getRepository(FinanceRecurringRule).findOneByOrFail({ id: rule.id })).nextRunDate).toBe('2026-04-30');
  });

  it('reporta por categoría, proveedor y cuenta', async () => {
    const tenant = await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Go Solar', slug: 'go-solar' } as any) as any);
    await income({ tenantId: (tenant as any).id });
    await expense({ tenantId: (tenant as any).id });
    const byCat = await reports.byCategory('2026-03-01', '2026-03-31');
    expect(byCat.map((r) => [r.name, r.totalMinor])).toEqual([['Suscripciones de planes', 10000000], ['Infraestructura (hosting, base de datos, CDN)', 3000000]]);
    const byTenant = await reports.byTenant('2026-03-01', '2026-03-31');
    expect(byTenant[0]).toMatchObject({ name: 'Go Solar', incomeMinor: 10000000, expenseMinor: 3000000, netMinor: 7000000 });
    const byVendor = await reports.byVendor('2026-03-01', '2026-03-31');
    expect(byVendor[0]).toMatchObject({ name: 'Sin proveedor', totalMinor: 3000000 });
    await expect(reports.summary('2026-04-01', '2026-03-01')).rejects.toThrow(/posterior/);
  });
});
