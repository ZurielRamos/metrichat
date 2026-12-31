/**
 * Planes pagados sobre un PostgreSQL real (Mercado Pago y la tasa de cambio, simulados).
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest subscriptions.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { BillingService } from '../billing/billing.service';
import { CreditBalance, CreditCost, CreditPlan, CreditTransaction, PlanType, TenantCreditCost } from '../billing/entities';
import { Inbox } from '../chats/inbox.entity';
import { Tenant } from '../tenants/tenant.entity';
import { User } from '../users/user.entity';
import { UserTenant } from '../users/user-tenant.entity';
import { TenantTrial } from '../trial/tenant-trial.entity';
import { TrialService } from '../trial/trial.service';
import { isTrialLocked } from '../auth/tenant-access.guard';
import { PlatformSetting } from './platform-setting.entity';
import { SettingsService } from './settings.service';
import { SubscriptionPlan } from './subscription-plan.entity';
import { TenantSubscription } from './tenant-subscription.entity';
import { SubscriptionsService } from './subscriptions.service';
import { addMonths } from './subscription-pricing';
import { AutoRenewal } from './auto-renewal.entity';
import { AutoRenewalService } from './auto-renewal.service';

const suite = testDbEnabled ? describe : describe.skip;
const UID = '00000000-0000-4000-8000-000000000001';
const RATE = { copPerUsd: 4000, source: 'trm' as const, asOf: '2026-12-30' };

suite('Planes pagados (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let svc: SubscriptionsService;
  let billing: BillingService;
  let trial: TrialService;
  let mp: Record<string, any>;
  let renewals: AutoRenewalService;
  let rate = RATE;
  let paymentsBus: { paymentObserved: jest.Mock };

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await ds.query(
      'TRUNCATE TABLE plan_auto_renewals, tenant_subscriptions, subscription_plans, platform_settings, tenant_trials, user_tenants, credit_buckets, credit_types, credit_transactions, credit_balances, credit_plans, inboxes, users, tenants RESTART IDENTITY CASCADE',
    );
    const config = new ConfigService({ TRIAL_CREDITS: '300', FRONTEND_URL: 'https://crm.test' });
    billing = new BillingService(
      ds.getRepository(CreditPlan), ds.getRepository(CreditBalance), ds.getRepository(CreditTransaction),
      ds.getRepository(CreditCost), ds.getRepository(TenantCreditCost), ds,
    );
    trial = new TrialService(ds.getRepository(Tenant), ds.getRepository(TenantTrial), ds.getRepository(Inbox), billing, config);
    mp = {
      configured: true,
      sandbox: true,
      createPreference: jest.fn(async () => ({ id: 'pref-1', checkoutUrl: 'https://sandbox.mercadopago.com.co/checkout/pref-1' })),
      getPayment: jest.fn(),
      verifySignature: jest.fn(() => true),
      subscriptionsConfigured: true,
      createPreapproval: jest.fn(async () => ({ id: 'pre-1', checkoutUrl: 'https://mp.test/subscriptions/checkout?preapproval_id=pre-1' })),
      getPreapproval: jest.fn(),
      updatePreapproval: jest.fn(async () => undefined),
      searchAuthorizedPayments: jest.fn(async () => []),
      getAuthorizedPayment: jest.fn(),
    };
    rate = RATE;
    paymentsBus = { paymentObserved: jest.fn() };
    const settings = new SettingsService(ds.getRepository(PlatformSetting));
    svc = new SubscriptionsService(
      ds.getRepository(SubscriptionPlan), ds.getRepository(TenantSubscription), ds.getRepository(Tenant),
      settings, { usdToCop: async () => rate } as any, mp as any, billing, trial, config,
      { applyPayment: jest.fn(), cancelStale: jest.fn(), history: jest.fn(async () => []) } as any,
      paymentsBus as any,
    );
    await billing.onModuleInit();
    await svc.onModuleInit();
    renewals = new AutoRenewalService(ds.getRepository(AutoRenewal), svc, mp as any, { usdToCop: async () => rate } as any);
  });

  const plan = (key: string) => ds.getRepository(SubscriptionPlan).findOneByOrFail({ key });
  const tenantRow = (id: string) => ds.getRepository(Tenant).findOneByOrFail({ id });
  const balance = async (id: string) => (await billing.getBalance(id)).available;

  async function trialAccount(members = 1) {
    const t = await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Go Solar', slug: 'go-solar', maxAgents: 5 }));
    for (let i = 0; i < members; i++) {
      const u = await ds.getRepository(User).save(ds.getRepository(User).create({ name: `U${i}`, email: `u${i}@go.co`, password: 'x', isActive: true }));
      await ds.getRepository(UserTenant).save(ds.getRepository(UserTenant).create({ userId: u.id, tenantId: t.id, role: (i === 0 ? 'owner' : 'admin') as any, status: 'active' }));
    }
    await trial.startForExisting(t.id);
    return t;
  }

  it('crea los planes iniciales y el catálogo trae el precio de los 4 períodos', async () => {
    const cat = await svc.catalog();
    expect(cat.plans.map((p) => p.key)).toEqual(['basico', 'avanzado', 'pro']);
    expect(cat.periods.map((p) => p.id)).toEqual(['monthly', 'quarterly', 'semiannual', 'annual']);
    expect(cat.plans[0].prices.annual).toMatchObject({ totalUsd: 201, perMonthUsd: 16.75 });
  });

  it('el superadmin edita planes y descuentos; valida los datos', async () => {
    const basico = await plan('basico');
    const updated = await svc.updatePlan(basico.id, { priceUsd: 30, maxUsers: 3, perks: ['  Soporte  ', ''] });
    expect(updated).toMatchObject({ priceUsd: 30, maxUsers: 3, perks: ['Soporte'] });
    await expect(svc.updatePlan(basico.id, { maxUsers: 0 })).rejects.toThrow(/entre 1 y 1000/);
    await expect(svc.createPlan({ key: 'basico', name: 'Otro', priceUsd: 1, creditsPerMonth: 1, maxUsers: 1, extraUserPriceUsd: 1 })).rejects.toThrow(/Ya existe/);
    expect(await svc.setDiscounts({ quarterly: 15 })).toMatchObject({ monthly: 0, quarterly: 15, annual: 33 });
    await expect(svc.setDiscounts({ annual: 95 })).rejects.toThrow(/entre 0 y 90/);
  });

  it('asignar un plan saca la cuenta de la prueba con sus créditos, usuarios y fecha de fin', async () => {
    const t = await trialAccount(3);
    const avanzado = await plan('avanzado');
    const r = await svc.assignByAdmin(t.id, { planId: avanzado.id, period: 'quarterly', extraUsers: 1 }, null);
    expect(r.current).toMatchObject({ status: 'active', period: 'quarterly', extraUsers: 1, priceUsd: 180.9 });
    const tenant = await tenantRow(t.id);
    expect(tenant).toMatchObject({ planStatus: 'active', trialEndsAt: null, maxAgents: 6 });
    expect(await balance(t.id)).toBe(10000);
    expect(Math.abs(r.current!.endsAt!.getTime() - addMonths(new Date(), 3).getTime())).toBeLessThan(60_000);
    expect((await ds.getRepository(CreditPlan).findOneByOrFail({ tenantId: t.id })).type).toBe(PlanType.PREPAID);
    expect((await ds.getRepository(TenantTrial).findOneByOrFail({ tenantId: t.id })).convertedAt).not.toBeNull();
  });

  it('compra con Mercado Pago: cobra en COP con la tasa del momento y activa al confirmar el pago', async () => {
    const t = await trialAccount();
    const basico = await plan('basico');
    const out = await svc.startCheckout(t.id, { planId: basico.id, period: 'monthly', extraUsers: 0 }, { id: UID, email: 'ana@go.co' });
    expect(out).toMatchObject({ amountCop: 100000, totalUsd: 25, checkoutUrl: expect.stringContaining('mercadopago') });
    const pref = mp.createPreference.mock.calls[0][0];
    expect(pref).toMatchObject({ amountCop: 100000, externalReference: out.subscriptionId, backUrl: 'https://crm.test/go-solar/plan?pago=resultado', notificationUrl: 'https://crm.test/api/payments/mercadopago/webhook' });

    // Mientras no se confirme, la cuenta sigue en prueba.
    expect((await tenantRow(t.id)).planStatus).toBe('trial');
    mp.getPayment.mockResolvedValue({ id: '999', status: 'approved', statusDetail: 'accredited', externalReference: out.subscriptionId, amount: 100000, currency: 'COP' });
    expect(await svc.processPayment('999')).toMatchObject({ status: 'active' });
    // Avisa a la contabilidad con el pago ya normalizado.
    expect(paymentsBus.paymentObserved).toHaveBeenCalledWith({
      provider: 'mercadopago',
      paymentId: '999',
      payment: expect.objectContaining({ provider: 'mercadopago', status: 'approved', grossAmount: 100000, currency: 'COP' }),
    });
    expect((await tenantRow(t.id)).planStatus).toBe('active');
    expect(await balance(t.id)).toBe(3000);
    // La misma notificación repetida no vuelve a activar ni a dar créditos.
    await billing.consume(t.id, { amount: 10, source: 'test' });
    await svc.processPayment('999');
    expect(await balance(t.id)).toBe(2990);
  });

  it('rechaza un pago que no coincide con el monto o la moneda, y no activa pagos rechazados', async () => {
    const t = await trialAccount();
    const basico = await plan('basico');
    const a = await svc.startCheckout(t.id, { planId: basico.id, period: 'monthly' }, { id: UID });
    mp.getPayment.mockResolvedValue({ id: '1', status: 'approved', statusDetail: '', externalReference: a.subscriptionId, amount: 500, currency: 'COP' });
    expect(await svc.processPayment('1')).toMatchObject({ status: 'failed' });
    const b = await svc.startCheckout(t.id, { planId: basico.id, period: 'monthly' }, { id: UID });
    mp.getPayment.mockResolvedValue({ id: '2', status: 'rejected', statusDetail: 'cc_rejected', externalReference: b.subscriptionId, amount: 100000, currency: 'COP' });
    expect(await svc.processPayment('2')).toMatchObject({ status: 'failed' });
    expect((await tenantRow(t.id)).planStatus).toBe('trial');
    // Un pago de otra cuenta no se puede confirmar desde esta.
    const other = await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Otra', slug: 'otra', maxAgents: 1 }));
    await expect(svc.processPayment('2', other.id)).rejects.toThrow(/no encontrado/);
    // Aunque el procesamiento falle, la contabilidad igual recibe el aviso (decide ella si aplica).
    expect(paymentsBus.paymentObserved).toHaveBeenLastCalledWith(expect.objectContaining({ paymentId: '2' }));
  });

  it('una cuenta con más usuarios que los del plan puede comprarlo y conserva a todos sus miembros', async () => {
    const t = await trialAccount(4);
    const basico = await plan('basico'); // 2 usuarios
    const out = await svc.startCheckout(t.id, { planId: basico.id, period: 'monthly', extraUsers: 0 }, { id: UID });
    expect(out.checkoutUrl).toBeTruthy();
    mp.getPayment.mockResolvedValue({ id: '555', status: 'approved', statusDetail: '', externalReference: out.subscriptionId, amount: out.amountCop, currency: 'COP' });
    expect(await svc.processPayment('555')).toMatchObject({ status: 'active' });
    expect((await tenantRow(t.id)).maxAgents).toBe(2);
    expect(await ds.getRepository(UserTenant).count({ where: { tenantId: t.id, status: 'active' } })).toBe(4);
  });

  it('renovar el mismo plan suma el período al final; cambiar de plan empieza ya', async () => {
    const t = await trialAccount();
    const basico = await plan('basico');
    const pro = await plan('pro');
    const first = (await svc.assignByAdmin(t.id, { planId: basico.id, period: 'monthly' }, null)).current!;
    const renewed = await svc.assignByAdmin(t.id, { planId: basico.id, period: 'quarterly' }, null);
    expect(renewed.endsAt!.toISOString()).toBe(addMonths(first.endsAt!, 3).toISOString());
    expect(renewed.current!.id).toBe(first.id); // sigue vigente el primero

    const upgraded = await svc.assignByAdmin(t.id, { planId: pro.id, period: 'monthly' }, null);
    expect(upgraded.current!.planId).toBe(pro.id);
    expect((await ds.getRepository(TenantSubscription).find({ where: { tenantId: t.id, status: 'replaced' } })).length).toBe(2);
    expect(await balance(t.id)).toBe(25000);
    expect((await tenantRow(t.id)).maxAgents).toBe(10);
  });

  it('cada mes entrega los créditos del plan y al terminar el período la cuenta queda en solo lectura', async () => {
    const t = await trialAccount();
    const basico = await plan('basico');
    const { current } = await svc.assignByAdmin(t.id, { planId: basico.id, period: 'quarterly' }, null);
    await billing.consume(t.id, { amount: 2500, source: 'test' });

    await svc.maintenance(addMonths(new Date(), 1));
    expect(await balance(t.id)).toBe(3000);
    await svc.maintenance(addMonths(new Date(), 2));
    expect(await balance(t.id)).toBe(3000);

    await svc.maintenance(new Date(current!.endsAt!.getTime() + 1000));
    const tenant = await tenantRow(t.id);
    expect(tenant.planStatus).toBe('expired');
    expect(isTrialLocked(tenant)).toBe(true);
    expect(await balance(t.id)).toBe(0);
  });

  it('el historial trae los períodos (sin los pagos nunca completados) y los usuarios frente al límite', async () => {
    const t = await trialAccount(3);
    const avanzado = await plan('avanzado');
    await svc.assignByAdmin(t.id, { planId: avanzado.id, period: 'monthly' }, null);
    await svc.startCheckout(t.id, { planId: avanzado.id, period: 'annual' }, { id: UID }); // queda pendiente
    const h = await svc.history(t.id);
    expect(h.subscriptions.map((s) => [s.status, s.period])).toEqual([['active', 'monthly']]);
    expect(h).toMatchObject({ members: 3, maxUsers: 5 });
  });

  it('una renovación pagada por adelantado toma el relevo sin cortar la cuenta', async () => {
    const t = await trialAccount();
    const basico = await plan('basico');
    const first = (await svc.assignByAdmin(t.id, { planId: basico.id, period: 'monthly' }, null)).current!;
    await svc.assignByAdmin(t.id, { planId: basico.id, period: 'monthly' }, null);
    await billing.consume(t.id, { amount: 1000, source: 'test' });
    await svc.maintenance(new Date(first.endsAt!.getTime() + 1000));
    expect((await tenantRow(t.id)).planStatus).toBe('active');
    expect(await balance(t.id)).toBe(3000);
  });

  describe('renovación automática', () => {
    const charge = (id: string, paymentId: string, amount = 100000, paymentStatus = 'approved') => ({
      id, preapprovalId: 'pre-1', status: 'processed', amount, currency: 'COP', paymentId, paymentStatus,
    });

    it('crea la suscripción en Mercado Pago con el período y el monto en COP', async () => {
      const t = await trialAccount();
      const basico = await plan('basico');
      const out = await renewals.start(t.id, { planId: basico.id, period: 'monthly' }, { id: UID, email: 'ana@go.co' });
      expect(out).toMatchObject({ autoRenew: true, amountCop: 100000, checkoutUrl: expect.stringContaining('preapproval_id=pre-1') });
      expect(mp.createPreapproval.mock.calls[0][0]).toMatchObject({
        amountCop: 100000, months: 1, payerEmail: 'ana@go.co', externalReference: `ren_${out.autoRenewalId}`,
        backUrl: 'https://crm.test/go-solar/plan?pago=renovacion',
      });
      expect(await renewals.current(t.id)).toMatchObject({ status: 'pending', mpPreapprovalId: 'pre-1' });
      // Mientras no se autorice ni se cobre, la cuenta sigue en prueba.
      expect((await tenantRow(t.id)).planStatus).toBe('trial');
    });

    it('al autorizarse y cobrarse activa el plan; repetir la sincronización no suma otro período', async () => {
      const t = await trialAccount();
      const basico = await plan('basico');
      const out = await renewals.start(t.id, { planId: basico.id, period: 'quarterly' }, { id: UID, email: 'ana@go.co' });
      mp.getPreapproval.mockResolvedValue({ id: 'pre-1', status: 'authorized', externalReference: `ren_${out.autoRenewalId}`, amount: 270000, nextPaymentDate: addMonths(new Date(), 3) });
      mp.searchAuthorizedPayments.mockResolvedValue([charge('ap-1', 'pay-1', 270000)]);
      expect(await renewals.sync('pre-1', t.id)).toMatchObject({ status: 'authorized', charged: 1 });
      const tenant = await tenantRow(t.id);
      expect(tenant.planStatus).toBe('active');
      const first = (await svc.current(t.id)).current!;
      expect(first).toMatchObject({ period: 'quarterly', source: 'mercadopago', mpPaymentId: 'pay-1', autoRenewalId: out.autoRenewalId });
      expect(await renewals.sync('pre-1', t.id)).toMatchObject({ charged: 0 });

      // El siguiente cobro (notificación de Mercado Pago) suma el período al final.
      mp.getAuthorizedPayment.mockResolvedValue(charge('ap-2', 'pay-2', 271000));
      expect(await renewals.processAuthorizedPayment('ap-2')).toMatchObject({ status: 'applied' });
      expect((await svc.current(t.id)).endsAt!.toISOString()).toBe(addMonths(first.endsAt!, 3).toISOString());
    });

    it('un cobro rechazado no activa nada', async () => {
      const t = await trialAccount();
      const basico = await plan('basico');
      await renewals.start(t.id, { planId: basico.id, period: 'monthly' }, { id: UID, email: 'ana@go.co' });
      mp.getAuthorizedPayment.mockResolvedValue(charge('ap-1', 'pay-1', 100000, 'rejected'));
      expect(await renewals.processAuthorizedPayment('ap-1')).toMatchObject({ status: 'skipped' });
      expect((await tenantRow(t.id)).planStatus).toBe('trial');
    });

    it('cancelar apaga la suscripción en Mercado Pago y deja el período pagado', async () => {
      const t = await trialAccount();
      const basico = await plan('basico');
      const out = await renewals.start(t.id, { planId: basico.id, period: 'monthly' }, { id: UID, email: 'ana@go.co' });
      mp.getPreapproval.mockResolvedValue({ id: 'pre-1', status: 'authorized', externalReference: `ren_${out.autoRenewalId}`, amount: 100000, nextPaymentDate: addMonths(new Date(), 1) });
      mp.searchAuthorizedPayments.mockResolvedValue([charge('ap-1', 'pay-1')]);
      await renewals.sync('pre-1');
      await renewals.cancel(t.id);
      expect(mp.updatePreapproval).toHaveBeenCalledWith('pre-1', { status: 'cancelled' });
      expect(await renewals.current(t.id)).toBeNull();
      expect((await tenantRow(t.id)).planStatus).toBe('active');
    });

    it('antes del cobro ajusta el monto en COP a la TRM (el precio en USD no cambia)', async () => {
      const t = await trialAccount();
      const basico = await plan('basico');
      const out = await renewals.start(t.id, { planId: basico.id, period: 'monthly' }, { id: UID, email: 'ana@go.co' });
      mp.getPreapproval.mockResolvedValue({ id: 'pre-1', status: 'authorized', externalReference: `ren_${out.autoRenewalId}`, amount: 100000, nextPaymentDate: new Date(Date.now() + 86_400_000) });
      await renewals.sync('pre-1');
      rate = { ...RATE, copPerUsd: 4100 };
      await renewals.adjustAmounts();
      expect(mp.updatePreapproval).toHaveBeenCalledWith('pre-1', { amountCop: 102500 });
      expect(await renewals.current(t.id)).toMatchObject({ amountCop: 102500, priceUsd: 25 });
      // Un cambio menor al 1% no toca la suscripción.
      mp.updatePreapproval.mockClear();
      rate = { ...RATE, copPerUsd: 4110 };
      await renewals.adjustAmounts();
      expect(mp.updatePreapproval).not.toHaveBeenCalled();
    });
  });
});
