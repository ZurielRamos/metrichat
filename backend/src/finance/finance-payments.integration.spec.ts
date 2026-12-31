/**
 * Registro contable de los pagos de las pasarelas sobre un PostgreSQL real (Mercado Pago, simulado).
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest finance-payments.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { CreditPurchase } from '../subscriptions/credit-purchase.entity';
import { SubscriptionPlan } from '../subscriptions/subscription-plan.entity';
import { TenantSubscription } from '../subscriptions/tenant-subscription.entity';
import { PaymentProvidersService } from '../payments/payment-providers.service';
import { ProviderPayment } from '../payments/payment-provider';
import { FinanceCatalogService } from './finance-catalog.service';
import { FinanceFxService } from './finance-fx.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinancePaymentsService } from './finance-payments.service';
import { FinanceReportsService } from './finance-reports.service';
import { FinanceCategory, FinanceEntry, FinancePeriodClose, FinanceVendor, FxRate } from './entities/finance.entity';
import { todayBogota } from './finance-money';

const suite = testDbEnabled ? describe : describe.skip;
const actor = { id: '00000000-0000-4000-8000-000000000001', email: 'fin@metrichat.co' };

const mpPayment = (over: Partial<ProviderPayment> = {}): ProviderPayment => ({
  provider: 'mercadopago',
  id: '9001',
  status: 'approved',
  rawStatus: 'approved',
  currency: 'COP',
  grossAmount: 48000,
  feeAmount: 1900.5,
  netAmount: 45800.5,
  taxWithheldAmount: 300,
  approvedAt: new Date('2026-03-10T15:00:00Z'),
  refunds: [],
  externalReference: 'pkg_x',
  payerEmail: 'ana@gosolar.co',
  ...over,
});

suite('Pagos de pasarelas → libro (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let providers: PaymentProvidersService;
  let payments: FinancePaymentsService;
  let ledger: FinanceLedgerService;
  let reports: FinanceReportsService;
  let getPayment: jest.Mock;
  let tenantId: string;
  let planId: string;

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
      'TRUNCATE TABLE finance_entries, finance_period_closes, finance_vendors, finance_categories, fx_rates, credit_purchases, tenant_subscriptions, subscription_plans, tenants RESTART IDENTITY CASCADE',
    );
    await ds.query('DROP SEQUENCE IF EXISTS finance_entry_seq');
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const catalog = new FinanceCatalogService(ds.getRepository(FinanceCategory), ds.getRepository(FinanceVendor), ds, audit as any);
    await catalog.onModuleInit();
    const fx = new FinanceFxService(ds.getRepository(FxRate), { usdToCop: async () => ({ copPerUsd: 4000, source: 'trm', asOf: '2026-12-30' }) } as any);
    ledger = new FinanceLedgerService(ds.getRepository(FinanceEntry), ds.getRepository(FinancePeriodClose), ds.getRepository(Tenant), ds, catalog, fx, audit as any, {} as any);
    reports = new FinanceReportsService(ds);
    providers = new PaymentProvidersService(new ConfigService({}));
    getPayment = jest.fn();
    providers.register({ key: 'mercadopago', label: 'Mercado Pago', currencies: ['COP'], enabled: true, createCheckout: jest.fn(), getPayment });
    payments = new FinancePaymentsService(ds, ledger, catalog, providers);
    payments.onModuleInit();

    tenantId = (await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Go Solar', slug: 'go-solar' } as any)) as any).id;
    planId = (
      await ds.getRepository(SubscriptionPlan).save(
        ds.getRepository(SubscriptionPlan).create({ key: 'pro', name: 'Pro', priceUsd: 99, creditsPerMonth: 25000, maxUsers: 10, extraUserPriceUsd: 10 } as any),
      ) as any
    ).id;
  });

  const paidPackage = (paymentId: string, amountCop = 48000) =>
    ds.getRepository(CreditPurchase).save(
      ds.getRepository(CreditPurchase).create({
        tenantId, packageId: tenantId, name: '5.000 créditos', credits: 5000, creditTypeKey: 'package', priceUsd: 12, amountCop, exchangeRate: 4000, status: 'paid', mpPaymentId: paymentId,
      }),
    );
  const paidSubscription = (paymentId: string, amountCop = 396000) =>
    ds.getRepository(TenantSubscription).save(
      ds.getRepository(TenantSubscription).create({
        tenantId, planId, period: 'monthly', months: 1, extraUsers: 0, status: 'active', source: 'mercadopago', priceUsd: 99, amountCop, exchangeRate: 4000, mpPaymentId: paymentId,
      } as any),
    );
  const entries = () => ds.getRepository(FinanceEntry).find({ order: { entryNumber: 'ASC' } });

  it('registra ingreso, comisión y retención una sola vez', async () => {
    await paidPackage('9001');
    const first = await payments.record({ provider: 'mercadopago', paymentId: '9001', payment: mpPayment() });
    expect(first).toMatchObject({ status: 'recorded' });
    expect(first.created).toHaveLength(3);
    const again = await payments.record({ provider: 'mercadopago', paymentId: '9001', payment: mpPayment() });
    expect(again.created).toHaveLength(0);

    const rows = await entries();
    expect(rows.map((e) => [e.kind, e.externalRef, e.amountMinor, e.accrualDate])).toEqual([
      ['income', 'payment:9001', 4800000, '2026-03-10'],
      ['expense', 'fee:9001', 190050, '2026-03-10'],
      ['expense', 'tax:9001', 30000, '2026-03-10'],
    ]);
    expect(rows[0]).toMatchObject({ tenantId, feeAmountMinor: 190050, withholdingMinor: 30000, source: 'payment_provider', externalProvider: 'mercadopago' });
    const vendor = await ds.getRepository(FinanceVendor).findOneByOrFail({ id: rows[1].vendorId! });
    expect(vendor).toMatchObject({ name: 'Mercado Pago', kind: 'payment_provider' });

    const s = await reports.summary('2026-03-01', '2026-03-31');
    expect(s.netMinor).toBe(4800000 - 190050 - 30000); // = lo que llegó a la cuenta (net_received)
  });

  it('suscripciones van a su categoría; los pendientes o sin venta no se registran', async () => {
    await paidSubscription('9100');
    await payments.record({ provider: 'mercadopago', paymentId: '9100', payment: mpPayment({ id: '9100', grossAmount: 396000, feeAmount: 0, taxWithheldAmount: 0 }) });
    const [income] = await entries();
    const cat = await ds.getRepository(FinanceCategory).findOneByOrFail({ id: income.categoryId });
    expect(cat.code).toBe('income.subscriptions');
    expect(income.description).toContain('Plan Pro (monthly) · Go Solar');

    expect((await payments.record({ provider: 'mercadopago', paymentId: '9100', payment: mpPayment({ id: '9100', status: 'pending' }) })).status).toBe('not_collected');
    expect((await payments.record({ provider: 'mercadopago', paymentId: '7', payment: mpPayment({ id: '7' }) })).status).toBe('unlinked');
  });

  it('reembolsos parciales y contracargo restan en los resultados', async () => {
    await paidPackage('9001');
    await payments.record({ provider: 'mercadopago', paymentId: '9001', payment: mpPayment({ feeAmount: 0, taxWithheldAmount: 0 }) });
    const refunded = mpPayment({ status: 'refunded', feeAmount: 0, taxWithheldAmount: 0, refunds: [{ id: 'r1', amount: 10000, date: new Date('2026-03-15T12:00:00Z') }] });
    await payments.record({ provider: 'mercadopago', paymentId: '9001', payment: refunded });
    await payments.record({ provider: 'mercadopago', paymentId: '9001', payment: { ...refunded, status: 'charged_back' } });
    const rows = await entries();
    expect(rows.map((e) => [e.externalRef, e.amountMinor])).toEqual([
      ['payment:9001', 4800000],
      ['refund:9001:r1', 1000000],
      ['chargeback:9001', 3800000],
    ]);
    const s = await reports.summary('2026-03-01', todayBogota());
    expect(s.netMinor).toBe(0);
  });

  it('si el mes del pago está cerrado, lo registra hoy y guarda la fecha original', async () => {
    await paidPackage('9001');
    await ledger.closePeriod('2026-03', {}, actor);
    await payments.record({ provider: 'mercadopago', paymentId: '9001', payment: mpPayment({ feeAmount: 0, taxWithheldAmount: 0 }) });
    const [e] = await entries();
    expect(e.accrualDate).toBe(todayBogota());
    expect(e.metadata).toMatchObject({ originalDate: '2026-03-10', closedPeriod: true });
  });

  it('dos avisos simultáneos del mismo pago dejan un solo ingreso', async () => {
    await paidPackage('9001');
    const ev = { provider: 'mercadopago' as const, paymentId: '9001', payment: mpPayment() };
    await Promise.all([payments.record(ev), payments.record(ev), payments.record(ev)]);
    expect((await entries()).filter((e) => e.kind === 'income')).toHaveLength(1);
    expect(await entries()).toHaveLength(3);
    expect(await ds.getRepository(FinanceVendor).count({ where: { name: 'Mercado Pago' } })).toBe(1);
  });

  it('el aviso de pago llega por el bus y se registra en segundo plano', async () => {
    await paidPackage('9001');
    getPayment.mockResolvedValue(mpPayment());
    providers.paymentObserved({ provider: 'mercadopago', paymentId: '9001' });
    for (let i = 0; i < 50 && (await ds.getRepository(FinanceEntry).count()) < 3; i++) await new Promise((r) => setTimeout(r, 20));
    expect(getPayment).toHaveBeenCalledWith('9001');
    expect(await ds.getRepository(FinanceEntry).count()).toBe(3);
  });

  it('la conciliación registra el historial, informa errores y diferencias', async () => {
    await paidPackage('1001');
    await paidSubscription('1002');
    await paidPackage('1003');
    getPayment.mockImplementation(async (id: string) => {
      if (id === '1003') throw new Error('Mercado Pago no respondió');
      return mpPayment({ id, grossAmount: id === '1002' ? 390000 : 48000, feeAmount: 0, taxWithheldAmount: 0 });
    });
    expect((await payments.status()).missing).toBe(3);
    const r = await payments.reconcile();
    expect(r).toMatchObject({ checked: 3, recorded: 2, remaining: 1 });
    expect(r.failed).toEqual([{ paymentId: '1003', error: 'Mercado Pago no respondió' }]);
    const st = await payments.status();
    expect(st.missing).toBe(1);
    // La suscripción esperaba 396.000 y Mercado Pago cobró 390.000.
    expect(st.mismatches).toEqual([expect.objectContaining({ paymentId: '1002', recordedMinor: 39000000, expectedMinor: 39600000 })]);
    expect(st.providers.find((p) => p.key === 'mercadopago')).toMatchObject({ available: true, enabled: true, role: 'domestic' });
    expect(st.providers.find((p) => p.key === 'stripe')).toMatchObject({ available: false, enabled: false });
  });
});
