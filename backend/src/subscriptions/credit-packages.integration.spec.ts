/**
 * Paquetes de créditos sobre un PostgreSQL real (Mercado Pago y la tasa, simulados).
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest credit-packages.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { BillingService } from '../billing/billing.service';
import { CreditBalance, CreditCost, CreditPlan, CreditTransaction, TenantCreditCost } from '../billing/entities';
import { Tenant } from '../tenants/tenant.entity';
import { CreditPackage } from './credit-package.entity';
import { CreditPurchase } from './credit-purchase.entity';
import { CreditPackagesService, PACKAGE_REF_PREFIX } from './credit-packages.service';

const suite = testDbEnabled ? describe : describe.skip;
const UID = '00000000-0000-4000-8000-000000000001';

suite('Paquetes de créditos (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let billing: BillingService;
  let svc: CreditPackagesService;
  let mp: { configured: boolean; createPreference: jest.Mock };
  let tenantId: string;

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await ds.query('TRUNCATE TABLE credit_purchases, credit_packages, credit_buckets, credit_types, credit_transactions, credit_balances, tenants RESTART IDENTITY CASCADE');
    billing = new BillingService(
      ds.getRepository(CreditPlan), ds.getRepository(CreditBalance), ds.getRepository(CreditTransaction),
      ds.getRepository(CreditCost), ds.getRepository(TenantCreditCost), ds,
    );
    await billing.onModuleInit();
    mp = { configured: true, createPreference: jest.fn(async () => ({ id: 'pref', checkoutUrl: 'https://mp.test/pref' })) };
    svc = new CreditPackagesService(
      ds.getRepository(CreditPackage), ds.getRepository(CreditPurchase), ds.getRepository(Tenant), billing,
      { usdToCop: async () => ({ copPerUsd: 4000, source: 'trm', asOf: '2026-12-30' }) } as any, mp as any, new ConfigService({ FRONTEND_URL: 'https://crm.test' }),
    );
    await svc.onModuleInit();
    tenantId = (await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Go Solar', slug: 'go-solar', planStatus: 'active' } as any)) as any).id;
  });

  const approved = (purchaseId: string, amount: number, id = '777') => ({
    id, status: 'approved', statusDetail: 'accredited', externalReference: `${PACKAGE_REF_PREFIX}${purchaseId}`, amount, currency: 'COP',
  });

  it('crea paquetes de ejemplo y valida los cambios del admin', async () => {
    const list = await svc.list();
    expect(list.map((p) => [p.credits, p.priceUsd, p.creditTypeKey])).toEqual([[1000, 12, 'package'], [5000, 50, 'package'], [15000, 135, 'package']]);
    await expect(svc.save(null, { name: 'Vacío', credits: 0, priceUsd: 1 })).rejects.toThrow(/mayor que 0/);
    await expect(svc.save(list[0].id, { creditTypeKey: 'plan' })).rejects.toThrow(/no el del plan/);
    expect(await svc.save(list[0].id, { creditTypeKey: 'gift', priceUsd: 10 })).toMatchObject({ creditTypeKey: 'gift', priceUsd: 10 });
  });

  it('compra un paquete: cobra en COP y al aprobarse entrega créditos que se mantienen', async () => {
    const pkg = (await svc.list())[1]; // 5.000 por US$50
    const out = await svc.startCheckout(tenantId, pkg.id, { id: UID, email: 'ana@go.co' });
    expect(out).toMatchObject({ amountCop: 200000, totalUsd: 50 });
    expect(mp.createPreference.mock.calls[0][0]).toMatchObject({
      externalReference: `${PACKAGE_REF_PREFIX}${out.purchaseId}`, amountCop: 200000, backUrl: 'https://crm.test/go-solar/creditos?pago=creditos',
    });
    expect(await svc.applyPayment(approved(out.purchaseId, 200000) as any)).toMatchObject({ status: 'paid' });
    const detail = await billing.getBalanceDetail(tenantId);
    expect(detail.byType.map((t) => [t.key, t.amount])).toEqual([['package', 5000]]);
    // Una notificación repetida no entrega dos veces.
    await svc.applyPayment(approved(out.purchaseId, 200000) as any);
    expect((await billing.getBalance(tenantId)).available).toBe(5000);
    // Vencer el plan no se lleva los créditos del paquete.
    await billing.expirePlanCredits(tenantId, 'plan_expired', 'x');
    expect((await billing.getBalance(tenantId)).available).toBe(5000);
  });

  it('no entrega créditos si el monto no coincide o el pago es rechazado', async () => {
    const pkg = (await svc.list())[0];
    const a = await svc.startCheckout(tenantId, pkg.id, { id: UID });
    expect(await svc.applyPayment(approved(a.purchaseId, 100) as any)).toMatchObject({ status: 'failed' });
    const b = await svc.startCheckout(tenantId, pkg.id, { id: UID });
    expect(await svc.applyPayment({ ...approved(b.purchaseId, 48000), status: 'rejected' } as any)).toMatchObject({ status: 'failed' });
    expect((await billing.getBalance(tenantId)).available).toBe(0);
  });

  it('una cuenta vencida debe elegir un plan antes de recargar', async () => {
    await ds.getRepository(Tenant).update(tenantId, { planStatus: 'expired' });
    const pkg = (await svc.list())[0];
    await expect(svc.startCheckout(tenantId, pkg.id, { id: UID })).rejects.toThrow(/Elige un plan/);
  });
});
