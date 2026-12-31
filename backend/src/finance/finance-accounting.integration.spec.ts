/**
 * Exportación contable y estado de resultados sobre un PostgreSQL real.
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest finance-accounting.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { DataSource } from 'typeorm';
import * as XLSX from 'xlsx';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { PlatformSetting } from '../subscriptions/platform-setting.entity';
import { SettingsService } from '../subscriptions/settings.service';
import { FinanceAccountingService } from './finance-accounting.service';
import { FinanceCatalogService } from './finance-catalog.service';
import { FinanceFxService } from './finance-fx.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinanceReportsService } from './finance-reports.service';
import { FinanceCategory, FinanceEntry, FinanceExport, FinancePeriodClose, FinanceVendor, FxRate } from './entities/finance.entity';

const suite = testDbEnabled ? describe : describe.skip;
const actor = { id: '00000000-0000-4000-8000-000000000001', email: 'fin@metrichat.co' };

suite('Exportación contable (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let catalog: FinanceCatalogService;
  let ledger: FinanceLedgerService;
  let reports: FinanceReportsService;
  let accounting: FinanceAccountingService;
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
    await ds.query('DROP TRIGGER IF EXISTS trg_finance_entries_guard ON finance_entries');
    await ds.query('DROP TRIGGER IF EXISTS trg_finance_entries_no_truncate ON finance_entries');
    await ds.query('TRUNCATE TABLE finance_entries, finance_exports, finance_period_closes, finance_vendors, finance_categories, fx_rates, platform_settings, tenants RESTART IDENTITY CASCADE');
    await ds.query('DROP SEQUENCE IF EXISTS finance_entry_seq');
    audit = { log: jest.fn() };
    catalog = new FinanceCatalogService(ds.getRepository(FinanceCategory), ds.getRepository(FinanceVendor), ds, audit as any);
    await catalog.onModuleInit();
    const fx = new FinanceFxService(ds.getRepository(FxRate), { usdToCop: async () => ({ copPerUsd: 4000, source: 'trm', asOf: '2026-12-30' }) } as any);
    ledger = new FinanceLedgerService(ds.getRepository(FinanceEntry), ds.getRepository(FinancePeriodClose), ds.getRepository(Tenant), ds, catalog, fx, audit as any, {} as any);
    reports = new FinanceReportsService(ds);
    accounting = new FinanceAccountingService(ds.getRepository(FinanceExport), ds.getRepository(FinanceCategory), ds, new SettingsService(ds.getRepository(PlatformSetting)), reports, audit as any);
    cat = Object.fromEntries((await catalog.listCategories()).map((c) => [c.code, c]));
  });

  const seed = async () => {
    const vendor = await catalog.createVendor({ name: 'Hetzner', kind: 'supplier', taxIdType: 'TAX_ID', taxId: 'DE812871812' }, actor);
    await ledger.create({ kind: 'income', categoryId: cat['income.subscriptions'].id, amount: 119000, taxAmount: 19000, accrualDate: '2026-03-05' }, actor);
    await ledger.create({ kind: 'expense', categoryId: cat['expense.infrastructure'].id, vendorId: vendor.id, amount: 50000, accrualDate: '2026-03-06' }, actor);
    const wrong = await ledger.create({ kind: 'expense', categoryId: cat['expense.infrastructure'].id, amount: 10000, accrualDate: '2026-03-07' }, actor);
    await ledger.reverse(wrong.id, { reason: 'Duplicado', date: '2026-03-08' }, actor);
    // Mes anterior para la comparación.
    await ledger.create({ kind: 'income', categoryId: cat['income.subscriptions'].id, amount: 80000, accrualDate: '2026-02-10' }, actor);
  };

  it('valida la configuración y la cuenta de cada categoría', async () => {
    await expect(accounting.saveSettings({ counterpartDefault: '11-10' }, actor)).rejects.toThrow(/dígitos/);
    await expect(catalog.updateCategory(cat['income'].id, { accountCode: '4170' }, actor)).rejects.toThrow(/subcategorías/);
    const s = await accounting.saveSettings({ voucherType: 'CC', counterpartDefault: '111005', counterpartByProvider: { mercadopago: '11200501' }, vatGenerated: '240801' }, actor);
    expect(s).toMatchObject({ counterpartDefault: '111005', counterpartByProvider: { mercadopago: '11200501' }, vatGenerated: '240801', vatDeductible: '' });
    expect(await accounting.getSettings()).toEqual(s);
  });

  it('no exporta mientras falten cuentas; luego genera un Excel cuadrado y lo registra', async () => {
    await seed();
    let p = await accounting.preview('2026-03-01', '2026-03-31');
    expect(p).toMatchObject({ entries: 4, canExport: false, lastExport: null, allClosed: false });
    expect(p.issues.map((i) => i.message)).toEqual(
      expect.arrayContaining(['La categoría "Suscripciones de planes" no tiene cuenta contable', 'Falta la cuenta de contrapartida (banco o pasarela)']),
    );
    await expect(accounting.export('2026-03-01', '2026-03-31', actor)).rejects.toThrow(/Completa las cuentas/);

    await accounting.saveSettings({ counterpartDefault: '111005', vatGenerated: '240801' }, actor);
    await catalog.updateCategory(cat['income.subscriptions'].id, { accountCode: '417005' }, actor);
    await catalog.updateCategory(cat['expense.infrastructure'].id, { accountCode: '513595' }, actor);
    p = await accounting.preview('2026-03-01', '2026-03-31');
    expect(p).toMatchObject({ canExport: true, balanced: true, lines: 9, totalDebitMinor: 11900000 + 5000000 + 1000000 + 1000000 });

    const out = await accounting.export('2026-03-01', '2026-03-31', actor);
    expect(out.filename).toBe('contabilidad-2026-03.xlsx');
    const wb = XLSX.read(out.buffer, { type: 'buffer' });
    expect(wb.SheetNames).toEqual(['Comprobantes', 'Terceros', 'Movimientos', 'Estado de resultados', 'Advertencias']);
    // El gasto sin proveedor y su reverso no tienen NIT: se exporta, pero con advertencia.
    expect(XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Advertencias'])).toEqual([
      { Nivel: 'Advertencia', Detalle: 'Gastos sin documento del proveedor (NIT o cédula)', Movimientos: 2 },
    ]);
    const lines = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Comprobantes']);
    expect(lines.slice(0, 3).map((l) => [l['Cuenta contable'], l['Débito'], l['Crédito']])).toEqual([
      ['111005', 119000, 0],
      ['417005', 0, 100000],
      ['240801', 0, 19000],
    ]);
    const debit = lines.reduce((s, l) => s + l['Débito'], 0);
    const credit = lines.reduce((s, l) => s + l['Crédito'], 0);
    expect(debit).toBe(credit);
    expect(lines.find((l) => l['Cuenta contable'] === '513595' && l['Identificación del tercero'] === 'DE812871812')).toBeDefined();
    expect(XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Terceros']).map((t) => t['Nombre'])).toContain('Hetzner');
    expect(out.record).toMatchObject({ entriesCount: 4, linesCount: 9, allClosed: false });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'finance.accounting.export' }));

    // Si después cambia el mes, la vista previa lo advierte.
    expect((await accounting.preview('2026-03-01', '2026-03-31')).lastExport).toMatchObject({ changedSince: false });
    await ledger.create({ kind: 'expense', categoryId: cat['expense.infrastructure'].id, amount: 1000, accrualDate: '2026-03-20' }, actor);
    expect((await accounting.preview('2026-03-01', '2026-03-31')).lastExport).toMatchObject({ changedSince: true });
    expect(await accounting.listExports()).toHaveLength(1);
  });

  it('marca si todos los meses del rango estaban cerrados', async () => {
    await seed();
    await accounting.saveSettings({ counterpartDefault: '111005' }, actor);
    await catalog.updateCategory(cat['income.subscriptions'].id, { accountCode: '417005' }, actor);
    await catalog.updateCategory(cat['expense.infrastructure'].id, { accountCode: '513595' }, actor);
    await ledger.closePeriod('2026-03', {}, actor);
    expect((await accounting.preview('2026-03-01', '2026-03-31')).allClosed).toBe(true);
    expect((await accounting.preview('2026-02-01', '2026-03-31')).allClosed).toBe(false);
  });

  it('estado de resultados por mes y comparado con el período anterior', async () => {
    await seed();
    const r = await reports.pnl('2026-03-01', '2026-03-31');
    expect(r.previous).toEqual({ from: '2026-01-29', to: '2026-02-28' });
    expect(r.months).toEqual(['2026-03']);
    const subs = r.lines.find((l) => l.code === 'income.subscriptions')!;
    expect(subs).toMatchObject({ totalMinor: 11900000, previousMinor: 8000000, variationPct: 48.8, byMonth: { '2026-03': 11900000 } });
    const infra = r.lines.find((l) => l.code === 'expense.infrastructure')!;
    expect(infra).toMatchObject({ totalMinor: 5000000, previousMinor: 0, variationPct: null }); // el reverso anula los 10.000
    expect(r.totals).toMatchObject({ incomeMinor: 11900000, expenseMinor: 5000000, netMinor: 6900000, previousNetMinor: 8000000 });
    expect(r.lines[0].kind).toBe('income');

    const q = await reports.pnl('2026-02-01', '2026-03-31');
    expect(q.months).toEqual(['2026-02', '2026-03']);
    expect(q.monthTotals.map((m) => m.netMinor)).toEqual([8000000, 6900000]);
  });
});
