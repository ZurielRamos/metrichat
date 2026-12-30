/**
 * Prueba gratis para cuentas que ya existían, sobre un PostgreSQL real. Se omite sin base de pruebas.
 *
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55446/trialtest npx jest trial-existing.integration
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
import { TenantTrial } from './tenant-trial.entity';
import { TrialService } from './trial.service';
import { isTrialLocked } from '../auth/tenant-access.guard';

const suite = testDbEnabled ? describe : describe.skip;
const DAY = 86_400_000;

suite('Prueba gratis para cuentas existentes (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let trial: TrialService;
  let billing: BillingService;

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await ds.query(
      'TRUNCATE TABLE tenant_trials, user_tenants, credit_buckets, credit_types, credit_transactions, credit_balances, credit_plans, inboxes, users, tenants RESTART IDENTITY CASCADE',
    );
    const config = new ConfigService({ TRIAL_CREDITS: '300' });
    billing = new BillingService(
      ds.getRepository(CreditPlan), ds.getRepository(CreditBalance), ds.getRepository(CreditTransaction),
      ds.getRepository(CreditCost), ds.getRepository(TenantCreditCost), ds,
    );
    trial = new TrialService(ds.getRepository(Tenant), ds.getRepository(TenantTrial), ds.getRepository(Inbox), billing, config);
    await billing.onModuleInit(); // conceptos de crédito del sistema
  });

  /** Cuenta normal con plan mensual, saldo y `members` miembros activos (el primero propietario). */
  async function account(name: string, members: number, opts: { isDev?: boolean; credits?: number } = {}) {
    const tenant = await ds.getRepository(Tenant).save(
      ds.getRepository(Tenant).create({ name, slug: name.toLowerCase().replace(/\s+/g, '-'), maxAgents: 5, isDev: opts.isDev ?? false }),
    );
    for (let i = 0; i < members; i++) {
      const user = await ds.getRepository(User).save(
        ds.getRepository(User).create({ name: `U${i}`, email: `u${i}.${tenant.slug}@x.co`, password: 'x', isActive: true }),
      );
      await ds.getRepository(UserTenant).save(
        ds.getRepository(UserTenant).create({ userId: user.id, tenantId: tenant.id, role: (i === 0 ? 'owner' : 'admin') as any, status: 'active' }),
      );
    }
    await billing.createPlan(tenant.id, { type: PlanType.MONTHLY, monthlyCredits: 0, rollover: false } as any);
    if (opts.credits) await billing.recharge(tenant.id, { amount: opts.credits } as any);
    return tenant;
  }

  it('pone una cuenta en prueba: 7 días desde hoy, 300 créditos, 1 usuario y conserva sus miembros', async () => {
    const t = await account('Go Solar', 3);
    const status = await trial.startForExisting(t.id);
    expect(status).toMatchObject({ isTrial: true, planStatus: 'trial', clock: 'running', daysLeft: 7, creditsGranted: 300, creditsAvailable: 300 });
    const tenant = await ds.getRepository(Tenant).findOneByOrFail({ id: t.id });
    expect(tenant.planStatus).toBe('trial');
    expect(tenant.maxAgents).toBe(1);
    expect(Math.abs(tenant.trialEndsAt!.getTime() - (Date.now() + 7 * DAY))).toBeLessThan(60_000);
    expect(await ds.getRepository(UserTenant).count({ where: { tenantId: t.id, status: 'active' } })).toBe(3);
    const plan = await ds.getRepository(CreditPlan).findOneByOrFail({ tenantId: t.id });
    expect(plan.type).toBe(PlanType.PREPAID);
  });

  it('deja los créditos de prueba en 300 y no toca los de otros conceptos (paquetes, regalos)', async () => {
    const t = await account('Con paquete', 1, { credits: 2998 }); // recarga = concepto regalo
    expect((await trial.startForExisting(t.id)).creditsAvailable).toBe(3298);
    const detail = await billing.getBalanceDetail(t.id);
    expect(detail.byType.map((x) => [x.key, x.amount])).toEqual([['trial', 300], ['gift', 2998]]);
    expect(await ds.getRepository(CreditTransaction).exists({ where: { tenantId: t.id, source: 'trial_grant' } })).toBe(true);
  });

  it('no inicia dos veces la prueba de una cuenta', async () => {
    const t = await account('Repetida', 1);
    await trial.startForExisting(t.id);
    await expect(trial.startForExisting(t.id)).rejects.toThrow(/ya tuvo una prueba/);
  });

  it('en lote: pone en prueba todas, también las de desarrollo; salta las que no tienen miembros', async () => {
    await account('Cliente A', 2);
    await account('Cliente B', 1);
    await account('Interna', 1, { isDev: true });
    await account('Vacía', 0);
    const r = await trial.startForAllExisting();
    expect(r.started.sort()).toEqual(['Cliente A', 'Cliente B', 'Interna']);
    expect(r.skipped.map((s) => [s.name, s.reason])).toEqual([['Vacía', 'La cuenta no tiene miembros activos']]);
    // Ejecutarlo otra vez no toca las que ya están en prueba.
    expect((await trial.startForAllExisting()).started).toEqual([]);
  });

  it('al vencer queda en solo lectura y pierde los créditos; extender la reactiva', async () => {
    const t = await account('Vence', 1);
    await trial.startForExisting(t.id);
    await ds.getRepository(Tenant).update(t.id, { trialEndsAt: new Date(Date.now() - 1000) });
    expect(isTrialLocked(await ds.getRepository(Tenant).findOneByOrFail({ id: t.id }))).toBe(true);
    await trial.processTrials();
    const expired = await ds.getRepository(Tenant).findOneByOrFail({ id: t.id });
    expect(expired.planStatus).toBe('expired');
    expect((await billing.getBalance(t.id)).available).toBe(0);
    await expect(trial.extend(t.id, 0, 100)).rejects.toThrow(/agrega días/);
    const back = await trial.extend(t.id, 3, 100);
    expect(back).toMatchObject({ planStatus: 'trial', daysLeft: 3, creditsAvailable: 100 });
    expect(isTrialLocked(await ds.getRepository(Tenant).findOneByOrFail({ id: t.id }))).toBe(false);
  });

  it('dar solo créditos a una prueba en curso no cambia la fecha', async () => {
    const t = await account('Créditos', 1);
    const before = await trial.startForExisting(t.id);
    const after = await trial.extend(t.id, 0, 200);
    expect(after.endsAt).toBe(before.endsAt);
    expect(after.creditsAvailable).toBe(500);
    await expect(trial.extend(t.id, 0, 0)).rejects.toThrow(/Agrega días, créditos o ambos/);
  });
});
