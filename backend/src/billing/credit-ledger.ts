import { BadRequestException } from '@nestjs/common';
import { EntityManager, In, IsNull, LessThanOrEqual, MoreThan } from 'typeorm';
import { CreditBalance, CreditBucket, CreditTransaction, CreditType, TransactionType } from './entities';
import type { CreditAllocation } from './entities/credit-transaction.entity';

/**
 * Libro de créditos por lotes. Todas las funciones corren dentro de una transacción que ya tiene
 * bloqueado el balance de la cuenta (lockBalance), así que no hay carreras entre gastos.
 *
 * - El saldo (`credit_balances.available`) es la suma de los lotes vigentes; se recalcula siempre.
 * - Al gastar se toma primero del concepto de menor prioridad; dentro del concepto, del lote que
 *   vence antes y luego del más antiguo.
 */

/** Conceptos que existen siempre. La prioridad inicial se puede cambiar en el admin. */
export const SYSTEM_CREDIT_TYPES: Array<Partial<CreditType>> = [
  {
    key: 'plan',
    name: 'Créditos del plan',
    description: 'Llegan cada mes con el plan. Los que no se usan se reemplazan en la siguiente entrega.',
    priority: 1,
    renewsMonthly: true,
    expiresWithPlan: true,
    isSystem: true,
  },
  {
    key: 'trial',
    name: 'Créditos de prueba',
    description: 'Los de la prueba gratis. Se pierden cuando termina la prueba.',
    priority: 2,
    expiresWithPlan: true,
    isSystem: true,
  },
  {
    key: 'gift',
    name: 'Créditos de regalo',
    description: 'Cortesías y compensaciones. Se mantienen de un mes a otro.',
    priority: 3,
    isSystem: true,
  },
  {
    key: 'package',
    name: 'Paquetes adicionales',
    description: 'Comprados por la cuenta. Se mantienen de un mes a otro.',
    priority: 4,
    isSystem: true,
  },
];

/** Concepto por defecto de los créditos devueltos cuando su lote original ya no existe. */
export const FALLBACK_TYPE = 'gift';

const EPS = 1e-6;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

export async function lockBalance(manager: EntityManager, tenantId: string): Promise<CreditBalance> {
  let balance = await manager.findOne(CreditBalance, { where: { tenantId }, lock: { mode: 'pessimistic_write' } });
  if (!balance) {
    await manager.createQueryBuilder().insert().into(CreditBalance).values({ tenantId, available: 0, reserved: 0 }).orIgnore().execute();
    balance = await manager.findOneOrFail(CreditBalance, { where: { tenantId }, lock: { mode: 'pessimistic_write' } });
  }
  return balance;
}

/** Lotes vigentes (con saldo y sin vencer), en el orden en que se gastan. */
export async function spendableBuckets(manager: EntityManager, tenantId: string, now = new Date()): Promise<CreditBucket[]> {
  const types = await manager.find(CreditType);
  const priority = new Map(types.map((t) => [t.key, t.priority]));
  const buckets = await manager.find(CreditBucket, {
    where: [
      { tenantId, remaining: MoreThan(EPS), expiresAt: IsNull() },
      { tenantId, remaining: MoreThan(EPS), expiresAt: MoreThan(now) },
    ],
  });
  return buckets.sort(
    (a, b) =>
      (priority.get(a.typeKey) ?? 999) - (priority.get(b.typeKey) ?? 999) ||
      (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

/** Recalcula el saldo disponible a partir de los lotes. */
export async function syncAvailable(manager: EntityManager, balance: CreditBalance): Promise<CreditBalance> {
  const buckets = await spendableBuckets(manager, balance.tenantId);
  balance.available = round4(buckets.reduce((s, b) => s + b.remaining, 0));
  return manager.save(balance);
}

/** Entrega créditos en un lote nuevo. La vigencia por defecto sale del concepto. */
export async function addBucket(
  manager: EntityManager,
  tenantId: string,
  typeKey: string,
  amount: number,
  opts: { expiresAt?: Date | null; referenceId?: string | null; description?: string | null } = {},
): Promise<CreditBucket> {
  const type = await manager.findOne(CreditType, { where: { key: typeKey } });
  if (!type) throw new BadRequestException(`El concepto de crédito "${typeKey}" no existe`);
  const expiresAt =
    opts.expiresAt !== undefined ? opts.expiresAt : type.validityDays ? new Date(Date.now() + type.validityDays * 86_400_000) : null;
  return manager.save(
    manager.create(CreditBucket, {
      tenantId,
      typeKey,
      granted: amount,
      remaining: amount,
      expiresAt,
      referenceId: opts.referenceId ?? null,
      description: opts.description ?? null,
    }),
  );
}

/** Toma `amount` de los lotes en orden de prioridad. Falla si no alcanza. */
export async function takeFromBuckets(manager: EntityManager, tenantId: string, amount: number, available: number): Promise<CreditAllocation[]> {
  if (amount <= EPS) return [];
  const buckets = await spendableBuckets(manager, tenantId);
  const total = buckets.reduce((s, b) => s + b.remaining, 0);
  if (total + EPS < amount) {
    throw new BadRequestException(`Créditos insuficientes. Disponible: ${round4(Math.min(total, available))}, requerido: ${amount}`);
  }
  const allocations: CreditAllocation[] = [];
  let left = amount;
  for (const b of buckets) {
    if (left <= EPS) break;
    const take = Math.min(b.remaining, left);
    b.remaining = round4(b.remaining - take);
    left = round4(left - take);
    allocations.push({ bucketId: b.id, typeKey: b.typeKey, amount: round4(take) });
  }
  await manager.save(buckets.filter((b) => allocations.some((a) => a.bucketId === b.id)));
  return allocations;
}

/**
 * Devuelve créditos a los lotes de donde salieron (empezando por el último). Lo que no tenga
 * lote de origen, o cuyo lote ya venció, va a un lote nuevo del concepto de respaldo.
 */
export async function returnToBuckets(
  manager: EntityManager,
  tenantId: string,
  allocations: CreditAllocation[] | null | undefined,
  amount: number,
  description: string,
): Promise<CreditAllocation[]> {
  let left = round4(amount);
  const out: CreditAllocation[] = [];
  const now = Date.now();
  for (const a of [...(allocations ?? [])].reverse()) {
    if (left <= EPS) break;
    const bucket = await manager.findOne(CreditBucket, { where: { id: a.bucketId, tenantId } });
    if (!bucket || (bucket.expiresAt && bucket.expiresAt.getTime() <= now)) continue;
    const back = Math.min(a.amount, left);
    bucket.remaining = round4(bucket.remaining + back);
    await manager.save(bucket);
    out.push({ bucketId: bucket.id, typeKey: bucket.typeKey, amount: round4(back) });
    left = round4(left - back);
  }
  if (left > EPS) {
    const b = await addBucket(manager, tenantId, FALLBACK_TYPE, left, { description });
    out.push({ bucketId: b.id, typeKey: b.typeKey, amount: left });
  }
  return out;
}

/** Vence lo que quede en los lotes de los conceptos indicados. Devuelve lo vencido. */
export async function expireTypes(manager: EntityManager, tenantId: string, typeKeys: string[]): Promise<{ amount: number; allocations: CreditAllocation[] }> {
  if (!typeKeys.length) return { amount: 0, allocations: [] };
  const buckets = await manager.find(CreditBucket, { where: { tenantId, typeKey: In(typeKeys), remaining: MoreThan(EPS) } });
  const allocations = buckets.map((b) => ({ bucketId: b.id, typeKey: b.typeKey, amount: b.remaining }));
  for (const b of buckets) b.remaining = 0;
  await manager.save(buckets);
  return { amount: round4(allocations.reduce((s, a) => s + a.amount, 0)), allocations };
}

/** Lotes cuya fecha de vencimiento ya pasó y aún tienen saldo (para el cron). */
export function dueBuckets(manager: EntityManager, now = new Date()): Promise<CreditBucket[]> {
  return manager.find(CreditBucket, { where: { remaining: MoreThan(EPS), expiresAt: LessThanOrEqual(now) } });
}

export function txn(
  manager: EntityManager,
  data: { tenantId: string; type: TransactionType; amount: number; balanceAfter: number; source: string; description: string; referenceId?: string | null; performedBy?: string | null; allocations?: CreditAllocation[] | null },
): Promise<CreditTransaction> {
  return manager.save(
    manager.create(CreditTransaction, {
      ...data,
      referenceId: data.referenceId ?? null,
      performedBy: data.performedBy ?? null,
      allocations: data.allocations?.length ? data.allocations : null,
    }),
  );
}
