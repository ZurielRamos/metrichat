/**
 * Consumo y movimientos de créditos de una cuenta sobre un PostgreSQL real.
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest credit-usage.integration
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { BillingService } from './billing.service';
import { CreditBalance, CreditCost, CreditPlan, CreditTransaction, TenantCreditCost } from './entities';
import { Tenant } from '../tenants/tenant.entity';
import { parseRange, parsePage, parseKind, sourceLabel } from './credit-usage';

describe('credit-usage (sin base de datos)', () => {
  const labels = new Map([['whatsapp_marketing', 'WhatsApp - Marketing'], ['sms', 'Envío SMS']]);
  it('da nombres legibles a los orígenes', () => {
    expect(sourceLabel('whatsapp_marketing', labels)).toBe('WhatsApp - Marketing');
    expect(sourceLabel('flow_ai', labels)).toBe('IA en flujos de conversación');
    expect(sourceLabel('campaign_sms', labels)).toBe('Campañas de SMS');
    expect(sourceLabel('campaign_email_transaccional', labels)).toBe('Campañas de email transaccional');
    expect(sourceLabel('campaign_fax', labels)).toBe('Campañas de fax');
    expect(sourceLabel('algo_nuevo', labels)).toBe('Algo nuevo');
    expect(sourceLabel(null, labels)).toBe('Otro');
  });
  it('valida el rango de fechas', () => {
    const now = new Date('2027-01-15T12:00:00Z');
    const d = parseRange(undefined, undefined, now);
    expect(d.to).toEqual(now);
    expect(now.getTime() - d.from.getTime()).toBe(30 * 86_400_000);
    expect(() => parseRange('nada', undefined)).toThrow(/inválidas/);
    expect(() => parseRange('2027-02-01T00:00:00Z', '2027-01-01T00:00:00Z')).toThrow(/anterior/);
    expect(() => parseRange('2025-01-01T00:00:00Z', '2027-01-01T00:00:00Z')).toThrow(/400 días/);
  });
  it('limita la paginación y el filtro', () => {
    expect(parsePage('500', '-3')).toEqual({ limit: 100, offset: 0 });
    expect(parsePage(undefined, '40')).toEqual({ limit: 25, offset: 40 });
    expect(parseKind('consumo')).toBe('consumo');
    expect(parseKind('DROP TABLE')).toBe('all');
  });
});

const suite = testDbEnabled ? describe : describe.skip;

suite('Consumo de créditos (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let billing: BillingService;
  let tenantId: string;
  let otherTenant: string;

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await ds.query('TRUNCATE TABLE credit_buckets, credit_types, credit_transactions, credit_balances, credit_costs, tenants RESTART IDENTITY CASCADE');
    billing = new BillingService(
      ds.getRepository(CreditPlan), ds.getRepository(CreditBalance), ds.getRepository(CreditTransaction),
      ds.getRepository(CreditCost), ds.getRepository(TenantCreditCost), ds,
    );
    await billing.onModuleInit();
    await billing.upsertCost('whatsapp_marketing', 'WhatsApp - Marketing', 5);
    const repo = ds.getRepository(Tenant);
    tenantId = (await repo.save(repo.create({ name: 'Go Solar', slug: 'go-solar' }))).id;
    otherTenant = (await repo.save(repo.create({ name: 'Otra', slug: 'otra' }))).id;
  });

  const range = () => ({ from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 60_000) });
  /** Mueve los movimientos de la cuenta a una fecha (UTC) para probar rangos y días. */
  const backdate = (iso: string, source: string) =>
    ds.query(`UPDATE credit_transactions SET created_at = ($1::timestamptz AT TIME ZONE 'UTC') WHERE tenant_id = $2 AND source = $3`, [iso, tenantId, source]);

  async function seed() {
    await billing.grantCredits(tenantId, 'gift', 1000, { source: 'admin_grant', description: 'Regalo' });
    await billing.consume(tenantId, { amount: 5, source: 'whatsapp_marketing', referenceId: 'm1' });
    await billing.consume(tenantId, { amount: 5, source: 'whatsapp_marketing', referenceId: 'm2' });
    await billing.refund(tenantId, 5, 'whatsapp_marketing', 'm2');
    await billing.consume(tenantId, { amount: 30, source: 'flow_ai' });
    await billing.reserve(tenantId, 100, 'send-1');
    await billing.settleReservation(tenantId, 100, 40, 'campaign_sms', 'send-1', 'Campaña "Enero" — 40 envíos × 1 créditos');
    // Otra cuenta: no debe aparecer.
    await billing.grantCredits(otherTenant, 'gift', 500, { source: 'admin_grant', description: 'Regalo' });
    await billing.consume(otherTenant, { amount: 99, source: 'flow_ai' });
  }

  it('resume el consumo neto por origen, sin reservas ni otras cuentas', async () => {
    await seed();
    const u = await billing.usageSummary(tenantId, range());
    expect(u.consumed).toBe(75); // 5 + 5 − 5 (devolución) + 30 + 40
    expect(u.operations).toBe(4);
    expect(u.received).toBe(1000);
    expect(u.bySource).toEqual([
      { source: 'campaign_sms', label: 'Campañas de SMS', credits: 40, count: 1 },
      { source: 'flow_ai', label: 'IA en flujos de conversación', credits: 30, count: 1 },
      { source: 'whatsapp_marketing', label: 'WhatsApp - Marketing', credits: 5, count: 2 },
    ]);
    expect(u.byDay.reduce((s, d) => s + d.credits, 0)).toBe(75);
  });

  it('agrupa los días en hora de Colombia y respeta el rango', async () => {
    await seed();
    // 02:00 UTC del 10 de enero = 21:00 del 9 de enero en Colombia.
    await backdate('2027-01-10T02:00:00Z', 'flow_ai');
    await backdate('2027-01-10T15:00:00Z', 'campaign_sms');
    const u = await billing.usageSummary(tenantId, { from: new Date('2027-01-09T05:00:00Z'), to: new Date('2027-01-11T05:00:00Z') });
    expect(u.byDay).toEqual([
      { day: '2027-01-09', credits: 30 },
      { day: '2027-01-10', credits: 40 },
    ]);
    expect(u.consumed).toBe(70);
    const before = await billing.usageSummary(tenantId, { from: new Date('2027-01-10T05:00:00Z'), to: new Date('2027-01-11T05:00:00Z') });
    expect(before.consumed).toBe(40);
  });

  it('lista los movimientos con filtros y paginación', async () => {
    await seed();
    const base = { ...range(), limit: 25, offset: 0, source: null };
    const all = await billing.listMovements(tenantId, { ...base, kind: 'all' });
    expect(all.total).toBe(6); // regalo, 2 consumos, devolución, IA, campaña (la reserva de 0 no aparece)
    expect(all.data.every((m) => m.amount !== 0)).toBe(true);
    expect(all.data[0]).toMatchObject({ source: 'campaign_sms', sourceLabel: 'Campañas de SMS', amount: -40 });

    const consumos = await billing.listMovements(tenantId, { ...base, kind: 'consumo' });
    expect(consumos.data.map((m) => m.type).sort()).toEqual(['consume', 'consume', 'consume', 'consume', 'refund']);

    const entradas = await billing.listMovements(tenantId, { ...base, kind: 'entrada' });
    expect(entradas.data.map((m) => [m.sourceLabel, m.amount])).toEqual([['Entregados por Metri.chat', 1000]]);

    const wa = await billing.listMovements(tenantId, { ...base, kind: 'all', source: 'whatsapp_marketing' });
    expect(wa.total).toBe(3);

    const page = await billing.listMovements(tenantId, { ...base, kind: 'all', limit: 2, offset: 4 });
    expect(page.data).toHaveLength(2);
    expect(page.total).toBe(6);
  });

  it('una cuenta sin movimientos da todo en cero', async () => {
    const u = await billing.usageSummary(tenantId, range());
    expect(u).toMatchObject({ consumed: 0, operations: 0, received: 0, expired: 0, bySource: [], byDay: [] });
    expect((await billing.listMovements(tenantId, { ...range(), kind: 'all', source: null, limit: 25, offset: 0 })).total).toBe(0);
  });
});
