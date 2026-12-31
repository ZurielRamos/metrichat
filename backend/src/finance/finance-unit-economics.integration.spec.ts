/**
 * Margen por cuenta y por plan sobre un PostgreSQL real.
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest finance-unit-economics.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { SubscriptionPlan } from '../subscriptions/subscription-plan.entity';
import { TenantSubscription } from '../subscriptions/tenant-subscription.entity';
import { CreditPackage } from '../subscriptions/credit-package.entity';
import { UsageCost } from '../usage-costs/usage-cost.entity';
import { FinanceCatalogService } from './finance-catalog.service';
import { FinanceFxService } from './finance-fx.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinanceUnitEconomicsService } from './finance-unit-economics.service';
import { FinanceCategory, FinanceEntry, FinancePeriodClose, FinanceVendor, FxRate } from './entities/finance.entity';

const suite = testDbEnabled ? describe : describe.skip;
const actor = { id: '00000000-0000-4000-8000-000000000001', email: 'fin@metrichat.co' };

suite('Margen por cuenta y plan (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let ledger: FinanceLedgerService;
  let report: FinanceUnitEconomicsService;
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
    await ds.query(
      'TRUNCATE TABLE finance_entries, finance_vendors, finance_categories, fx_rates, usage_costs, credit_transactions, credit_packages, tenant_subscriptions, subscription_plans, tenants RESTART IDENTITY CASCADE',
    );
    await ds.query('DROP SEQUENCE IF EXISTS finance_entry_seq');
    const audit = { log: jest.fn() };
    const catalog = new FinanceCatalogService(ds.getRepository(FinanceCategory), ds.getRepository(FinanceVendor), ds, audit as any);
    await catalog.onModuleInit();
    const fx = new FinanceFxService(ds.getRepository(FxRate), { usdToCop: async () => ({ copPerUsd: 4100, source: 'trm', asOf: '2026-12-30' }) } as any);
    ledger = new FinanceLedgerService(ds.getRepository(FinanceEntry), ds.getRepository(FinancePeriodClose), ds.getRepository(Tenant), ds, catalog, fx, audit as any, {} as any);
    report = new FinanceUnitEconomicsService(ds, fx);
    cat = Object.fromEntries((await catalog.listCategories()).map((c) => [c.code, c]));
  });

  const tenant = async (name: string, planStatus = 'active') =>
    ((await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name, slug: name.toLowerCase(), planStatus } as any))) as any).id as string;
  const cost = (tenantId: string | null, costUsd: number | null, at: string, source = 'flow_ai_conversation', model = 'openai/gpt-4o-mini') =>
    ds.query(`INSERT INTO usage_costs (tenant_id, provider, category, source, model, units_in, units_out, cost_usd, cost_estimated, credits_charged, occurred_at) VALUES ($1,'openrouter','ai',$2,$3,1000,100,$4,false,0,$5)`, [
      tenantId, source, model, costUsd, at,
    ]);
  const consume = (tenantId: string, amount: number, source: string, at: string) =>
    ds.query(`INSERT INTO credit_transactions (tenant_id, type, amount, balance_after, source, created_at) VALUES ($1, 'consume', $2, 0, $3, $4)`, [tenantId, -amount, source, at]);

  it('calcula ingresos, costo de IA en COP con la TRM del día y margen por cuenta y plan', async () => {
    const plan = await ds.getRepository(SubscriptionPlan).save(ds.getRepository(SubscriptionPlan).create({ key: 'pro', name: 'Pro', priceUsd: 99, creditsPerMonth: 25000, maxUsers: 10, extraUserPriceUsd: 10 } as any));
    await ds.getRepository(CreditPackage).save(ds.getRepository(CreditPackage).create({ name: '1.000', credits: 1000, priceUsd: 12 } as any));
    await ds.getRepository(CreditPackage).save(ds.getRepository(CreditPackage).create({ name: '15.000', credits: 15000, priceUsd: 135 } as any));
    const goSolar = await tenant('GoSolar');
    const trial = await tenant('Prueba', 'trial');
    await ds.getRepository(TenantSubscription).save(
      ds.getRepository(TenantSubscription).create({ tenantId: goSolar, planId: (plan as any).id, period: 'monthly', months: 1, status: 'active', source: 'mercadopago', priceUsd: 99, amountCop: 400000 } as any),
    );
    await ds.query(`INSERT INTO fx_rates (from_currency, to_currency, rate_date, rate, source) VALUES ('USD','COP','2026-03-01',4000,'trm'), ('USD','COP','2026-03-15',4200,'trm')`);

    // Ingreso 400.000 COP y comisión 15.000 atribuidos a GoSolar.
    await ledger.create({ kind: 'income', categoryId: cat['income.subscriptions'].id, amount: 400000, accrualDate: '2026-03-02', tenantId: goSolar }, actor);
    await ledger.create({ kind: 'expense', categoryId: cat['expense.gateway_fees'].id, amount: 15000, accrualDate: '2026-03-02', tenantId: goSolar }, actor);
    // Lo pagado a OpenRouter en el mes (recarga).
    await ledger.create({ kind: 'expense', categoryId: cat['expense.ai_apis'].id, amount: 200000, accrualDate: '2026-03-05' }, actor);

    // Costos de IA: 10 USD a 4.000 (antes del 15) + 5 USD a 4.200; la cuenta en prueba gasta 2 USD.
    await cost(goSolar, 10, '2026-03-10T15:00:00Z');
    await cost(goSolar, 5, '2026-03-20T15:00:00Z');
    await cost(trial, 2, '2026-03-21T15:00:00Z', 'flow_ai_extraction', 'google/gemini-2.0-flash-001');
    await cost(null, 1, '2026-03-21T15:00:00Z', 'automation_ai'); // uso sin cuenta
    await cost(goSolar, 99, '2026-04-01T06:00:00Z'); // abril en Colombia (01:00): fuera del rango
    await consume(goSolar, 3000, 'flow_ai', '2026-03-10T15:00:00Z');
    await consume(goSolar, 500, 'whatsapp', '2026-03-10T15:00:00Z');
    await consume(trial, 600, 'flow_ai', '2026-03-21T15:00:00Z');

    const r = await report.report('2026-03-01', '2026-03-31');

    const gs = r.byTenant.find((t) => t.tenantId === goSolar)!;
    expect(gs).toMatchObject({ plan: 'Pro', revenueMinor: 40000000, attributedCostsMinor: 1500000, aiCostUsd: 15, aiCalls: 2, creditsConsumed: 3500, aiCreditsConsumed: 3000 });
    expect(gs.aiCostMinor).toBe((10 * 4000 + 5 * 4200) * 100); // 61.000 COP
    expect(gs.grossMarginMinor).toBe(40000000 - 1500000 - 6100000);
    expect(gs.marginPct).toBe(81);

    const tr = r.byTenant.find((t) => t.tenantId === trial)!;
    expect(tr).toMatchObject({ plan: 'Prueba gratis', revenueMinor: 0, aiCostMinor: 2 * 4200 * 100, grossMarginMinor: -840000 });
    expect(r.byTenant[0].tenantId).toBe(trial); // primero las que más pierden

    expect(r.byPlan.find((p) => p.plan === 'Pro')).toMatchObject({ tenants: 1, pricePer1000CreditsUsd: 3.96 });
    expect(r.totals).toMatchObject({
      aiCostUsd: 18,
      aiCalls: 4,
      platformAiCostUsd: 1,
      aiCreditsConsumed: 3600,
      salePricePer1000CreditsUsd: { min: 9, max: 12 },
      paidToAiProvidersMinor: 20000000,
    });
    // IA de flujos: 17 USD por 3.600 créditos de IA → 4,72 USD por 1.000 créditos.
    expect(r.totals.aiCostPer1000CreditsUsd).toBeCloseTo(4.722222, 5);
    expect(r.bySource.map((s) => s.source)).toEqual(['flow_ai_conversation', 'flow_ai_extraction', 'automation_ai']);
    expect(r.byModel[0]).toMatchObject({ model: 'openai/gpt-4o-mini', calls: 3, costUsd: 16 });
  });

  it('sin TRM guardada usa la tasa actual; llamadas sin precio se informan', async () => {
    const t = await tenant('Solo');
    await cost(t, 1, '2026-03-10T15:00:00Z');
    await cost(t, null, '2026-03-11T15:00:00Z');
    const r = await report.report('2026-03-01', '2026-03-31');
    expect(r.fx.fallbackRate).toBe(4100);
    expect(r.byTenant[0].aiCostMinor).toBe(410000);
    expect(r.totals.unpricedCalls).toBe(1);
    await expect(report.report('2026-04-01', '2026-03-01')).rejects.toThrow(/posterior/);
  });
});
