/**
 * Créditos por concepto (lotes) sobre un PostgreSQL real.
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest credit-ledger.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { BillingService } from './billing.service';
import { CreditBalance, CreditBucket, CreditCost, CreditPlan, CreditTransaction, CreditType, TenantCreditCost, TransactionType } from './entities';
import { Tenant } from '../tenants/tenant.entity';

const suite = testDbEnabled ? describe : describe.skip;

suite('Créditos por concepto (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let billing: BillingService;
  let tenantId: string;

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await ds.query('TRUNCATE TABLE credit_buckets, credit_types, credit_transactions, credit_balances, tenants RESTART IDENTITY CASCADE');
    billing = new BillingService(
      ds.getRepository(CreditPlan), ds.getRepository(CreditBalance), ds.getRepository(CreditTransaction),
      ds.getRepository(CreditCost), ds.getRepository(TenantCreditCost), ds,
    );
    await billing.onModuleInit();
    tenantId = (await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Go Solar', slug: 'go-solar' }))).id;
  });

  const byType = async () => Object.fromEntries((await billing.getBalanceDetail(tenantId)).byType.map((t) => [t.key, t.amount]));
  const available = async () => (await billing.getBalance(tenantId)).available;
  const give = (typeKey: string, amount: number, expiresAt?: Date | null) =>
    billing.grantCredits(tenantId, typeKey, amount, { source: 'test', description: 'test', expiresAt });

  it('crea los conceptos del sistema en orden: plan, prueba, regalo, paquete', async () => {
    expect((await billing.listCreditTypes()).map((t) => [t.key, t.priority])).toEqual([['plan', 1], ['trial', 2], ['gift', 3], ['package', 4]]);
  });

  it('gasta por prioridad de concepto y el saldo es la suma de los lotes', async () => {
    await give('package', 500);
    await give('gift', 100);
    await give('plan', 300);
    expect(await available()).toBe(900);
    const tx = await billing.consume(tenantId, { amount: 350, source: 'whatsapp_marketing' });
    expect(tx.allocations?.map((a) => [a.typeKey, a.amount])).toEqual([['plan', 300], ['gift', 50]]);
    expect(await byType()).toEqual({ gift: 50, package: 500 });
    expect(await available()).toBe(550);
  });

  it('cambiar la prioridad cambia de dónde se gasta', async () => {
    await give('plan', 300);
    await give('package', 500);
    await billing.reorderCreditTypes(['package', 'plan', 'trial', 'gift']);
    await billing.consume(tenantId, { amount: 100, source: 'x' });
    expect(await byType()).toEqual({ package: 400, plan: 300 });
    await expect(billing.reorderCreditTypes(['plan'])).rejects.toThrow(/todos los conceptos/);
  });

  it('dentro de un concepto gasta primero el lote que vence antes', async () => {
    await give('gift', 100, null);
    const soon = await give('gift', 100, new Date(Date.now() + 86_400_000));
    void soon;
    const tx = await billing.consume(tenantId, { amount: 50, source: 'x' });
    const bucket = await ds.getRepository(CreditBucket).findOneByOrFail({ id: tx.allocations![0].bucketId });
    expect(bucket.expiresAt).not.toBeNull();
  });

  it('sin saldo suficiente no gasta nada', async () => {
    await give('plan', 10);
    await expect(billing.consume(tenantId, { amount: 20, source: 'x' })).rejects.toThrow(/insuficientes/);
    expect(await available()).toBe(10);
  });

  it('el reembolso vuelve al mismo lote del que salió', async () => {
    await give('plan', 3);
    await give('package', 100);
    await billing.consume(tenantId, { amount: 5, source: 'whatsapp_marketing', referenceId: 'conv-1' });
    expect(await byType()).toEqual({ package: 98 });
    await billing.refund(tenantId, 5, 'whatsapp_marketing', 'conv-1');
    expect(await byType()).toEqual({ plan: 3, package: 100 });
  });

  it('una reserva cobra lo usado y devuelve lo no usado a sus lotes', async () => {
    await give('plan', 50);
    await give('package', 100);
    await billing.reserve(tenantId, 80, 'send-1');
    expect(await available()).toBe(70);
    await billing.settleReservation(tenantId, 80, 30, 'campaign_whatsapp', 'send-1');
    expect(await byType()).toEqual({ plan: 20, package: 100 });
    expect((await billing.getBalance(tenantId)).reserved).toBe(0);
  });

  it('la entrega mensual reemplaza solo los créditos del plan; los paquetes y regalos se mantienen', async () => {
    await give('plan', 3000);
    await give('package', 1000);
    await give('gift', 200);
    await billing.consume(tenantId, { amount: 2500, source: 'x' });
    await billing.setTypeCredits(tenantId, 'plan', 3000, 'plan_credits', 'Créditos del mes');
    expect(await byType()).toEqual({ plan: 3000, gift: 200, package: 1000 });
  });

  it('al terminar el plan o la prueba vencen solo los conceptos que se pierden con el plan', async () => {
    await give('plan', 3000);
    await give('trial', 300);
    await give('package', 1000);
    await give('gift', 200);
    expect(await billing.expirePlanCredits(tenantId, 'plan_expired', 'vencen {n}')).toBe(3300);
    expect(await byType()).toEqual({ gift: 200, package: 1000 });
    const tx = await ds.getRepository(CreditTransaction).findOneByOrFail({ tenantId, source: 'plan_expired' });
    expect(tx).toMatchObject({ type: TransactionType.EXPIRE, amount: -3300, description: 'vencen 3300' });
  });

  it('un concepto con vigencia vence sus lotes con el cron', async () => {
    const promo = await billing.saveCreditType(null, { key: 'promo', name: 'Promoción', validityDays: 30 });
    expect(promo.priority).toBe(5);
    await billing.grantCredits(tenantId, 'promo', 100, { source: 'test', description: 'promo' });
    const b = await ds.getRepository(CreditBucket).findOneByOrFail({ tenantId, typeKey: 'promo' });
    expect(Math.round((b.expiresAt!.getTime() - Date.now()) / 86_400_000)).toBe(30);
    await give('package', 50);
    await billing.expireDueBuckets(new Date(Date.now() + 31 * 86_400_000));
    expect(await byType()).toEqual({ package: 50 });
  });

  it('la recarga del admin va a regalo por defecto o al concepto indicado', async () => {
    await billing.recharge(tenantId, { amount: 100 });
    await billing.recharge(tenantId, { amount: 50, typeKey: 'package' });
    expect(await byType()).toEqual({ gift: 100, package: 50 });
  });

  it('los conceptos del sistema no se desactivan; los nuevos validan su identificador', async () => {
    await expect(billing.saveCreditType('plan', { isActive: false })).rejects.toThrow(/sistema/);
    await expect(billing.saveCreditType(null, { key: 'Mal Id', name: 'X' })).rejects.toThrow(/identificador/);
    const plan = await billing.saveCreditType('plan', { expiresWithPlan: false, name: 'Del plan' });
    expect(plan).toMatchObject({ name: 'Del plan', expiresWithPlan: true }); // el del plan siempre vence con el plan
  });

  it('pasa a lotes el saldo de las cuentas anteriores a los conceptos', async () => {
    const other = await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Vieja', slug: 'vieja', planStatus: 'trial' } as any));
    await ds.getRepository(CreditBalance).save(ds.getRepository(CreditBalance).create({ tenantId: (other as any).id, available: 250, reserved: 0 }));
    await billing.onModuleInit();
    const detail = await billing.getBalanceDetail((other as any).id);
    expect(detail.byType.map((t) => [t.key, t.amount])).toEqual([['trial', 250]]);
    await billing.onModuleInit(); // no duplica
    expect((await billing.getBalance((other as any).id)).available).toBe(250);
    expect(await ds.getRepository(CreditType).count()).toBe(4);
  });
});
