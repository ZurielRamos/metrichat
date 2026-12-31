import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { templateCreditAction } from './template-billing';
import {
  CreditPlan,
  CreditBalance,
  CreditTransaction,
  CreditCost,
  TenantCreditCost,
  PlanType,
  TransactionType,
  CreditType,
  CreditBucket,
} from './entities';
import type { CreditAllocation } from './entities/credit-transaction.entity';
import {
  FALLBACK_TYPE,
  SYSTEM_CREDIT_TYPES,
  addBucket,
  dueBuckets,
  expireTypes,
  lockBalance,
  returnToBuckets,
  spendableBuckets,
  syncAvailable,
  takeFromBuckets,
  txn,
} from './credit-ledger';
import { CreatePlanDto, RechargeDto, ConsumeCreditsDto } from './dto';
import { KIND_TYPES, USAGE_TIMEZONE, sourceLabel, type MovementKind } from './credit-usage';

@Injectable()
export class BillingService implements OnModuleInit {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @InjectRepository(CreditPlan)
    private readonly planRepo: Repository<CreditPlan>,
    @InjectRepository(CreditBalance)
    private readonly balanceRepo: Repository<CreditBalance>,
    @InjectRepository(CreditTransaction)
    private readonly transactionRepo: Repository<CreditTransaction>,
    @InjectRepository(CreditCost)
    private readonly costRepo: Repository<CreditCost>,
    @InjectRepository(TenantCreditCost)
    private readonly tenantCostRepo: Repository<TenantCreditCost>,
    private readonly dataSource: DataSource,
  ) {}

  // ─── PLANES ──────────────────────────────────────────

  async createPlan(tenantId: string, dto: CreatePlanDto): Promise<CreditPlan> {
    const existing = await this.planRepo.findOne({ where: { tenantId } });
    if (existing) {
      // Update existing plan instead of rejecting
      existing.type = dto.type;
      existing.monthlyCredits = dto.monthlyCredits ?? existing.monthlyCredits;
      existing.rollover = dto.rollover ?? existing.rollover;
      existing.lowBalanceThreshold = dto.lowBalanceThreshold ?? existing.lowBalanceThreshold;
      return this.planRepo.save(existing);
    }

    const plan = this.planRepo.create({
      tenantId,
      type: dto.type,
      monthlyCredits: dto.monthlyCredits ?? 0,
      rollover: dto.rollover ?? false,
      lowBalanceThreshold: dto.lowBalanceThreshold ?? 100,
    });

    const savedPlan = await this.planRepo.save(plan);

    // Crear balance inicial
    const balance = this.balanceRepo.create({ tenantId, available: 0, reserved: 0 });
    await this.balanceRepo.save(balance);

    // Si es mensual, otorgar créditos iniciales
    if (dto.type === PlanType.MONTHLY && plan.monthlyCredits > 0) {
      await this.grantMonthlyCredits(tenantId, plan.monthlyCredits);
    }

    return savedPlan;
  }

  // ─── LOTES POR CONCEPTO ──────────────────────────────

  async onModuleInit(): Promise<void> {
    try {
      await this.seedCreditTypes();
      await this.migrateLegacyBalances();
    } catch (err) {
      this.logger.warn(`No se pudieron preparar los conceptos de crédito: ${(err as Error).message}`);
    }
  }

  private async seedCreditTypes(): Promise<void> {
    const repo = this.dataSource.getRepository(CreditType);
    for (const t of SYSTEM_CREDIT_TYPES) {
      if (!(await repo.exists({ where: { key: t.key! } }))) await repo.save(repo.create(t));
    }
  }

  /**
   * Cuentas que tenían saldo antes de los lotes: su saldo pasa a un lote del concepto que
   * corresponde (prueba si están en prueba, plan si tienen un plan vigente, regalo si no).
   */
  private async migrateLegacyBalances(): Promise<void> {
    const rows: Array<{ tenant_id: string; available: string; bucket_total: string | null; plan_status: string | null; has_plan: boolean }> =
      await this.dataSource.query(`
        SELECT b.tenant_id, b.available,
               (SELECT sum(remaining) FROM credit_buckets cb WHERE cb.tenant_id = b.tenant_id) AS bucket_total,
               t.plan_status,
               EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'tenant_subscriptions')
                 AND EXISTS (SELECT 1 FROM tenant_subscriptions s WHERE s.tenant_id = b.tenant_id AND s.status = 'active') AS has_plan
        FROM credit_balances b LEFT JOIN tenants t ON t.id = b.tenant_id
        WHERE b.available > 0`);
    for (const r of rows) {
      if (r.bucket_total !== null) continue; // ya usa lotes
      const typeKey = r.plan_status === 'trial' ? 'trial' : r.has_plan ? 'plan' : FALLBACK_TYPE;
      await this.dataSource.transaction(async (manager) => {
        const balance = await lockBalance(manager, r.tenant_id);
        if (await manager.exists(CreditBucket, { where: { tenantId: r.tenant_id } })) return;
        await addBucket(manager, r.tenant_id, typeKey, balance.available, { expiresAt: null, description: 'Saldo anterior a los conceptos de crédito' });
        await syncAvailable(manager, balance);
      });
      this.logger.log(`Saldo de ${r.tenant_id} pasado a lotes (${typeKey}: ${r.available})`);
    }
  }

  listCreditTypes(): Promise<CreditType[]> {
    return this.dataSource.getRepository(CreditType).find({ order: { priority: 'ASC', name: 'ASC' } });
  }

  async saveCreditType(key: string | null, input: Partial<CreditType>): Promise<CreditType> {
    const repo = this.dataSource.getRepository(CreditType);
    const existing = key ? await repo.findOne({ where: { key } }) : null;
    if (key && !existing) throw new NotFoundException('Concepto no encontrado');
    const out: Partial<CreditType> = {};
    if (!existing) {
      const k = String(input.key ?? '').trim().toLowerCase();
      if (!/^[a-z0-9_-]{2,40}$/.test(k)) throw new BadRequestException('El identificador usa minúsculas, números, guiones o guion bajo (2 a 40)');
      if (await repo.exists({ where: { key: k } })) throw new BadRequestException('Ya existe un concepto con ese identificador');
      out.key = k;
      out.isSystem = false;
      out.renewsMonthly = false;
      const last = await repo.find({ order: { priority: 'DESC' }, take: 1 });
      out.priority = (last[0]?.priority ?? 0) + 1;
    }
    if (input.name !== undefined || !existing) {
      const name = String(input.name ?? '').trim();
      if (name.length < 2 || name.length > 60) throw new BadRequestException('El nombre debe tener entre 2 y 60 caracteres');
      out.name = name;
    }
    if (input.description !== undefined) out.description = String(input.description).trim().slice(0, 200);
    if (input.expiresWithPlan !== undefined && !existing?.renewsMonthly) out.expiresWithPlan = !!input.expiresWithPlan;
    if (input.validityDays !== undefined) {
      const v = input.validityDays === null ? null : Number(input.validityDays);
      if (v !== null && (!Number.isInteger(v) || v < 1 || v > 3650)) throw new BadRequestException('La vigencia debe ser un número de días entre 1 y 3650, o vacía');
      out.validityDays = v;
    }
    if (input.isActive !== undefined) {
      if (existing?.isSystem && !input.isActive) throw new BadRequestException('Los conceptos del sistema no se pueden desactivar');
      out.isActive = !!input.isActive;
    }
    return repo.save(existing ? Object.assign(existing, out) : repo.create(out));
  }

  /** Orden de gasto: la lista de identificadores, del que se gasta primero al último. */
  async reorderCreditTypes(keys: string[]): Promise<CreditType[]> {
    const repo = this.dataSource.getRepository(CreditType);
    const all = await repo.find();
    if (!Array.isArray(keys) || keys.length !== all.length || new Set(keys).size !== keys.length || keys.some((k) => !all.some((t) => t.key === k))) {
      throw new BadRequestException('Envía todos los conceptos, cada uno una vez');
    }
    await this.dataSource.transaction(async (manager) => {
      for (const [i, key] of keys.entries()) await manager.update(CreditType, { key }, { priority: i + 1 });
    });
    return this.listCreditTypes();
  }

  /** Saldo con el detalle por concepto, en el orden en que se gasta. */
  async getBalanceDetail(tenantId: string) {
    const balance = await this.getBalance(tenantId);
    const [types, buckets] = await Promise.all([this.listCreditTypes(), spendableBuckets(this.dataSource.manager, tenantId)]);
    const byType = types
      .map((t) => {
        const own = buckets.filter((b) => b.typeKey === t.key);
        const expiries = own.map((b) => b.expiresAt).filter((d): d is Date => !!d);
        return {
          key: t.key,
          name: t.name,
          priority: t.priority,
          renewsMonthly: t.renewsMonthly,
          expiresWithPlan: t.expiresWithPlan,
          amount: Math.round(own.reduce((s, b) => s + b.remaining, 0) * 10000) / 10000,
          nextExpiry: expiries.length ? new Date(Math.min(...expiries.map((d) => d.getTime()))) : null,
        };
      })
      .filter((t) => t.amount > 0);
    return { available: balance.available, reserved: balance.reserved, byType };
  }

  /** Entrega créditos de un concepto en un lote nuevo. */
  async grantCredits(
    tenantId: string,
    typeKey: string,
    amount: number,
    opts: { source: string; description: string; referenceId?: string | null; performedBy?: string | null; expiresAt?: Date | null; type?: TransactionType },
  ): Promise<CreditBalance> {
    if (!(amount > 0)) throw new BadRequestException('La cantidad de créditos debe ser mayor que 0');
    return this.dataSource.transaction(async (manager) => {
      const balance = await lockBalance(manager, tenantId);
      const bucket = await addBucket(manager, tenantId, typeKey, amount, { expiresAt: opts.expiresAt, referenceId: opts.referenceId, description: opts.description });
      await syncAvailable(manager, balance);
      await txn(manager, {
        tenantId, type: opts.type ?? TransactionType.GRANT, amount, balanceAfter: balance.available, source: opts.source,
        description: opts.description, referenceId: opts.referenceId, performedBy: opts.performedBy,
        allocations: [{ bucketId: bucket.id, typeKey, amount }],
      });
      return balance;
    });
  }

  /**
   * Reemplaza los créditos de un concepto: vence lo que quede de él y entrega `amount` nuevos.
   * Es la entrega mensual del plan y el saldo de la prueba. No toca los otros conceptos.
   */
  async setTypeCredits(tenantId: string, typeKey: string, amount: number, source: string, description: string, referenceId?: string): Promise<CreditBalance> {
    return this.dataSource.transaction(async (manager) => {
      const balance = await lockBalance(manager, tenantId);
      const expired = await expireTypes(manager, tenantId, [typeKey]);
      if (expired.amount <= 0 && amount <= 0) return balance; // nada que cambiar
      const allocations = [...expired.allocations.map((a) => ({ ...a, amount: -a.amount }))];
      if (amount > 0) {
        const b = await addBucket(manager, tenantId, typeKey, amount, { referenceId, description });
        allocations.push({ bucketId: b.id, typeKey, amount });
      }
      await syncAvailable(manager, balance);
      await txn(manager, {
        tenantId, type: amount >= expired.amount ? TransactionType.GRANT : TransactionType.EXPIRE,
        amount: Math.round((amount - expired.amount) * 10000) / 10000, balanceAfter: balance.available, source, description, referenceId, allocations,
      });
      return balance;
    });
  }

  /** Vence los créditos que se pierden al terminar la prueba o el plan (los paquetes y regalos quedan). */
  async expirePlanCredits(tenantId: string, source: string, description: string, referenceId?: string): Promise<number> {
    const keys = (await this.listCreditTypes()).filter((t) => t.expiresWithPlan).map((t) => t.key);
    return this.dataSource.transaction(async (manager) => {
      const balance = await lockBalance(manager, tenantId);
      const expired = await expireTypes(manager, tenantId, keys);
      if (expired.amount <= 0) return 0;
      await syncAvailable(manager, balance);
      await txn(manager, {
        tenantId, type: TransactionType.EXPIRE, amount: -expired.amount, balanceAfter: balance.available, source, description: description.replace('{n}', String(expired.amount)), referenceId,
        allocations: expired.allocations.map((a) => ({ ...a, amount: -a.amount })),
      });
      return expired.amount;
    });
  }

  /**
   * Otorga los créditos de una prueba gratis: un único abono del concepto "trial".
   * Cada cuenta lo recibe una sola vez (si ya hay un abono 'trial_grant', no hace nada).
   */
  async grantTrialCredits(tenantId: string, amount: number): Promise<CreditBalance> {
    if (await this.transactionRepo.exists({ where: { tenantId, source: 'trial_grant' } })) return this.getBalance(tenantId);
    return this.grantCredits(tenantId, 'trial', amount, { source: 'trial_grant', description: `Créditos de la prueba gratis: +${amount}` });
  }

  /** Deja los créditos de prueba de la cuenta en exactamente `amount` (los demás conceptos no cambian). */
  async setTrialCredits(tenantId: string, amount: number): Promise<CreditBalance> {
    return this.setTypeCredits(tenantId, 'trial', amount, 'trial_grant', `Saldo de la prueba gratis: ${amount} créditos`);
  }

  /** Fin de la prueba: vencen los créditos de prueba (y los demás que se pierden con el plan). */
  async expireTrialCredits(tenantId: string): Promise<number> {
    return this.expirePlanCredits(tenantId, 'trial_expired', 'Fin de la prueba gratis: vencen {n} créditos no usados');
  }

  /** Cada hora: vence los lotes cuya vigencia terminó. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'credit-bucket-expiry' })
  async expireDueBuckets(now = new Date()): Promise<void> {
    const due = await dueBuckets(this.dataSource.manager, now);
    for (const tenantId of [...new Set(due.map((b) => b.tenantId))]) {
      try {
        await this.dataSource.transaction(async (manager) => {
          const balance = await lockBalance(manager, tenantId);
          const mine = (await dueBuckets(manager, now)).filter((b) => b.tenantId === tenantId);
          const amount = Math.round(mine.reduce((s, b) => s + b.remaining, 0) * 10000) / 10000;
          if (amount <= 0) return;
          const allocations = mine.map((b) => ({ bucketId: b.id, typeKey: b.typeKey, amount: -b.remaining }));
          for (const b of mine) b.remaining = 0;
          await manager.save(mine);
          await syncAvailable(manager, balance);
          await txn(manager, { tenantId, type: TransactionType.EXPIRE, amount: -amount, balanceAfter: balance.available, source: 'credits_expired', description: `Vencen ${amount} créditos por fin de vigencia`, allocations });
        });
      } catch (err) {
        this.logger.error(`No se pudieron vencer los lotes de ${tenantId}: ${(err as Error).message}`);
      }
    }
  }

  async updatePlan(tenantId: string, dto: Partial<CreatePlanDto>): Promise<CreditPlan> {
    const plan = await this.planRepo.findOne({ where: { tenantId } });
    if (!plan) {
      throw new NotFoundException('No se encontró un plan para esta cuenta');
    }

    Object.assign(plan, dto);
    return this.planRepo.save(plan);
  }

  async getPlan(tenantId: string): Promise<CreditPlan | null> {
    return this.planRepo.findOne({ where: { tenantId } });
  }

  // ─── BALANCE ─────────────────────────────────────────

  async getBalance(tenantId: string): Promise<CreditBalance> {
    let balance = await this.balanceRepo.findOne({ where: { tenantId } });
    if (!balance) {
      balance = this.balanceRepo.create({ tenantId, available: 0, reserved: 0 });
      balance = await this.balanceRepo.save(balance);
    }
    return balance;
  }

  // ─── RECARGA (PREPAGO) ──────────────────────────────

  /** Recarga manual (admin): créditos del concepto indicado (por defecto, regalo). */
  async recharge(tenantId: string, dto: RechargeDto, performedBy?: string): Promise<CreditBalance> {
    const typeKey = dto.typeKey || FALLBACK_TYPE;
    const expiresAt = dto.expiresInDays ? new Date(Date.now() + dto.expiresInDays * 86_400_000) : undefined;
    return this.grantCredits(tenantId, typeKey, dto.amount, {
      type: TransactionType.PURCHASE,
      source: 'recharge',
      referenceId: dto.paymentRef ?? null,
      description: dto.description ?? `Recarga de ${dto.amount} créditos`,
      performedBy: performedBy ?? null,
      expiresAt,
    });
  }

  // ─── CONSUMO ─────────────────────────────────────────

  /**
   * Consume créditos de una cuenta, en el orden de prioridad de los conceptos. Usa lock
   * pesimista para evitar race conditions. Retorna la transacción registrada.
   */
  async consume(tenantId: string, dto: ConsumeCreditsDto, performedBy?: string): Promise<CreditTransaction> {
    return this.dataSource.transaction(async (manager) => {
      const balance = await manager.findOne(CreditBalance, { where: { tenantId }, lock: { mode: 'pessimistic_write' } });
      if (!balance) {
        throw new NotFoundException('No se encontró balance para esta cuenta');
      }
      const allocations = await takeFromBuckets(manager, tenantId, dto.amount, balance.available);
      await syncAvailable(manager, balance);
      return txn(manager, {
        tenantId, type: TransactionType.CONSUME, amount: -dto.amount, balanceAfter: balance.available, source: dto.source ?? 'consume',
        referenceId: dto.referenceId ?? null, description: dto.description ?? `Consumo de ${dto.amount} créditos`, performedBy, allocations,
      });
    });
  }

  /**
   * Verifica si una cuenta tiene suficientes créditos para una acción.
   */
  async hasCredits(tenantId: string, amount: number): Promise<boolean> {
    const balance = await this.balanceRepo.findOne({ where: { tenantId } });
    if (!balance) return false;
    return balance.available >= amount;
  }

  /**
   * Obtiene el costo de una acción. Retorna null si no está configurada.
   */
  async getActionCost(action: string): Promise<number | null> {
    const cost = await this.costRepo.findOne({ where: { action, isActive: true } });
    return cost ? cost.cost : null;
  }

  /**
   * Consume créditos basándose en la acción configurada.
   * Prioriza el costo a nivel de tenant sobre el global.
   */
  async consumeByAction(
    tenantId: string,
    action: string,
    referenceId?: string,
    performedBy?: string,
  ): Promise<CreditTransaction> {
    const cost = await this.getEffectiveActionCost(tenantId, action);
    if (cost === null) {
      throw new BadRequestException(`Acción "${action}" no tiene un costo configurado`);
    }

    return this.consume(tenantId, {
      amount: cost,
      source: action,
      referenceId,
    }, performedBy);
  }

  // ─── PLANTILLAS DE WHATSAPP ─────────────────────────

  /**
   * Cobra el envío de una plantilla de WhatsApp según su categoría de Meta.
   * Si la acción no tiene costo configurado (o es 0) no se cobra. Devuelve lo cobrado, para
   * poder devolverlo con refundTemplate si Meta rechaza el envío.
   */
  async chargeTemplate(
    tenantId: string,
    category: string | null | undefined,
    referenceId?: string,
    performedBy?: string,
  ): Promise<number> {
    const action = templateCreditAction(category);
    const cost = await this.getEffectiveActionCost(tenantId, action);
    if (!cost || cost <= 0) return 0;
    try {
      await this.consume(tenantId, { amount: cost, source: action, referenceId }, performedBy);
    } catch (err) {
      // Sin balance es lo mismo que sin créditos.
      if (err instanceof NotFoundException) {
        throw new BadRequestException(`Créditos insuficientes. Disponible: 0, requerido: ${cost}`);
      }
      throw err;
    }
    return cost;
  }

  /** Devuelve lo cobrado por una plantilla que Meta no aceptó. */
  async refundTemplate(
    tenantId: string,
    amount: number,
    category: string | null | undefined,
    referenceId?: string,
  ): Promise<void> {
    if (!amount || amount <= 0) return;
    await this.refund(tenantId, amount, templateCreditAction(category), referenceId);
  }

  // ─── RESERVA (para campañas en proceso) ─────────────

  /**
   * Reserva créditos para una campaña en proceso.
   * Mueve créditos de available a reserved.
   */
  async reserve(tenantId: string, amount: number, referenceId?: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const balance = await manager.findOne(CreditBalance, { where: { tenantId }, lock: { mode: 'pessimistic_write' } });
      if (!balance) {
        throw new NotFoundException('No se encontró balance para esta cuenta');
      }
      if (balance.available < amount) {
        throw new BadRequestException(
          `Créditos insuficientes para reservar. Disponible: ${balance.available}, requerido: ${amount}`,
        );
      }
      const allocations = await takeFromBuckets(manager, tenantId, amount, balance.available);
      balance.reserved += amount;
      await syncAvailable(manager, balance);
      await txn(manager, {
        tenantId, type: TransactionType.CONSUME, amount: 0, balanceAfter: balance.available, source: 'campaign_reserve',
        referenceId: referenceId ?? null, description: `Reserva de ${amount} créditos para campaña`, allocations,
      });
    });
  }

  /**
   * Liquida una reserva: cobra los créditos usados y devuelve el resto a los lotes de donde salió.
   * @param reservedAmount - Total que se reservó inicialmente
   * @param usedAmount - Total efectivamente consumido
   */
  async settleReservation(
    tenantId: string,
    reservedAmount: number,
    usedAmount: number,
    source: string,
    referenceId?: string,
    description?: string,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const balance = await manager.findOne(CreditBalance, { where: { tenantId }, lock: { mode: 'pessimistic_write' } });
      if (!balance) {
        throw new NotFoundException('No se encontró balance para esta cuenta');
      }
      const actualReserved = Math.min(reservedAmount, balance.reserved);
      balance.reserved -= actualReserved;
      const reservation = referenceId
        ? await manager.findOne(CreditTransaction, { where: { tenantId, source: 'campaign_reserve', referenceId }, order: { createdAt: 'DESC' } })
        : null;
      // Lo usado sale de los primeros lotes de la reserva; lo no usado vuelve a los últimos.
      const used: CreditAllocation[] = [];
      let left = usedAmount;
      for (const a of reservation?.allocations ?? []) {
        if (left <= 0) break;
        const part = Math.min(a.amount, left);
        used.push({ ...a, amount: part });
        left -= part;
      }
      const released = actualReserved - usedAmount;
      if (released > 0) {
        await returnToBuckets(manager, tenantId, reservation?.allocations, released, 'Créditos liberados de una reserva');
      }
      await syncAvailable(manager, balance);
      if (usedAmount > 0) {
        await txn(manager, {
          tenantId, type: TransactionType.CONSUME, amount: -usedAmount, balanceAfter: balance.available, source,
          referenceId: referenceId ?? null, description: description ?? `Consumo de ${usedAmount} créditos`, allocations: used,
        });
      }
    });
  }

  // ─── REEMBOLSO ──────────────────────────────────────

  /** Devuelve créditos a los lotes del consumo original (el último con esa referencia). */
  async refund(
    tenantId: string,
    amount: number,
    source: string,
    referenceId?: string,
  ): Promise<CreditBalance> {
    return this.dataSource.transaction(async (manager) => {
      const balance = await manager.findOne(CreditBalance, { where: { tenantId }, lock: { mode: 'pessimistic_write' } });
      if (!balance) {
        throw new NotFoundException('No se encontró balance para esta cuenta');
      }
      const original = referenceId
        ? await manager.findOne(CreditTransaction, { where: { tenantId, type: TransactionType.CONSUME, source, referenceId }, order: { createdAt: 'DESC' } })
        : null;
      const allocations = await returnToBuckets(manager, tenantId, original?.allocations, amount, 'Reembolso');
      await syncAvailable(manager, balance);
      await txn(manager, {
        tenantId, type: TransactionType.REFUND, amount, balanceAfter: balance.available, source,
        referenceId: referenceId ?? null, description: `Reembolso de ${amount} créditos`, allocations,
      });
      return balance;
    });
  }

  // ─── HISTORIAL ──────────────────────────────────────

  async getTransactions(
    tenantId: string,
    options?: { limit?: number; offset?: number },
  ): Promise<{ data: CreditTransaction[]; total: number }> {
    const [data, total] = await this.transactionRepo.findAndCount({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: options?.limit ?? 50,
      skip: options?.offset ?? 0,
    });
    return { data, total };
  }

  async getAllTransactions(
    options?: { limit?: number; offset?: number },
  ): Promise<{ data: CreditTransaction[]; total: number }> {
    const [data, total] = await this.transactionRepo.findAndCount({
      order: { createdAt: 'DESC' },
      relations: { tenant: true },
      take: options?.limit ?? 50,
      skip: options?.offset ?? 0,
    });
    return { data, total };
  }

  // ─── CONSUMO DE LA CUENTA ───────────────────────────

  private async costLabels(): Promise<Map<string, string>> {
    const costs = await this.costRepo.find({ select: { action: true, label: true } });
    return new Map(costs.filter((c) => !c.action.startsWith('__')).map((c) => [c.action, c.label]));
  }

  /**
   * Movimientos de créditos de la cuenta en un rango, con filtros por tipo y origen. Se omiten
   * los movimientos de 0 créditos (reservas de campañas: el cobro real llega al liquidarlas).
   */
  async listMovements(
    tenantId: string,
    q: { kind: MovementKind; source?: string | null; from: Date; to: Date; limit: number; offset: number },
  ) {
    const qb = this.transactionRepo
      .createQueryBuilder('t')
      .where('t.tenant_id = :tenantId', { tenantId })
      .andWhere('t.amount <> 0')
      .andWhere(`t.created_at >= (:from::timestamptz AT TIME ZONE 'UTC') AND t.created_at < (:to::timestamptz AT TIME ZONE 'UTC')`, {
        from: q.from.toISOString(),
        to: q.to.toISOString(),
      });
    if (q.kind !== 'all') qb.andWhere('t.type IN (:...types)', { types: KIND_TYPES[q.kind] });
    if (q.source) qb.andWhere('t.source = :source', { source: q.source });
    const [rows, total] = await qb.orderBy('t.created_at', 'DESC').addOrderBy('t.id', 'DESC').take(q.limit).skip(q.offset).getManyAndCount();
    const labels = await this.costLabels();
    return {
      total,
      data: rows.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount,
        balanceAfter: t.balanceAfter,
        source: t.source,
        sourceLabel: sourceLabel(t.source, labels),
        description: t.description,
        referenceId: t.referenceId,
        createdAt: t.createdAt,
      })),
    };
  }

  /**
   * Resumen del consumo en un rango: total neto (consumos menos devoluciones), por origen y por
   * día (en hora de Colombia), y lo que entró y venció.
   */
  async usageSummary(tenantId: string, range: { from: Date; to: Date }) {
    const params = [tenantId, range.from.toISOString(), range.to.toISOString()];
    const inRange = `tenant_id = $1 AND created_at >= ($2::timestamptz AT TIME ZONE 'UTC') AND created_at < ($3::timestamptz AT TIME ZONE 'UTC')`;
    const [bySourceRows, byDayRows, totalsRows] = await Promise.all([
      this.dataSource.query(
        `SELECT source,
                SUM(-amount)::float AS credits,
                COUNT(*) FILTER (WHERE type = 'consume')::int AS count
           FROM credit_transactions
          WHERE ${inRange} AND type IN ('consume', 'refund') AND amount <> 0
          GROUP BY source`,
        params,
      ),
      this.dataSource.query(
        `SELECT to_char(date_trunc('day', (created_at AT TIME ZONE 'UTC') AT TIME ZONE '${USAGE_TIMEZONE}'), 'YYYY-MM-DD') AS day,
                SUM(-amount)::float AS credits
           FROM credit_transactions
          WHERE ${inRange} AND type IN ('consume', 'refund') AND amount <> 0
          GROUP BY 1 ORDER BY 1`,
        params,
      ),
      this.dataSource.query(
        `SELECT COALESCE(SUM(amount) FILTER (WHERE type IN ('grant', 'purchase', 'adjustment') AND amount > 0), 0)::float AS received,
                COALESCE(SUM(-amount) FILTER (WHERE type = 'expire'), 0)::float AS expired
           FROM credit_transactions
          WHERE ${inRange}`,
        params,
      ),
    ]);
    const labels = await this.costLabels();
    const round = (n: number) => Math.round(n * 10000) / 10000;
    const bySource = (bySourceRows as Array<{ source: string | null; credits: number; count: number }>)
      .map((r) => ({ source: r.source ?? '', label: sourceLabel(r.source, labels), credits: round(r.credits), count: r.count }))
      .filter((r) => r.credits !== 0 || r.count > 0)
      .sort((a, b) => b.credits - a.credits);
    const consumed = round(bySource.reduce((s, r) => s + r.credits, 0));
    return {
      from: range.from,
      to: range.to,
      timezone: USAGE_TIMEZONE,
      consumed,
      operations: bySource.reduce((s, r) => s + r.count, 0),
      received: round(totalsRows[0]?.received ?? 0),
      expired: round(totalsRows[0]?.expired ?? 0),
      bySource,
      byDay: (byDayRows as Array<{ day: string; credits: number }>).map((r) => ({ day: r.day, credits: round(r.credits) })),
    };
  }

  // ─── COSTOS ─────────────────────────────────────────

  async getAllCosts(): Promise<CreditCost[]> {
    return this.costRepo.find({ order: { action: 'ASC' } });
  }

  async upsertCost(action: string, label: string, cost: number): Promise<CreditCost> {
    let existing = await this.costRepo.findOne({ where: { action } });
    if (existing) {
      existing.label = label;
      existing.cost = cost;
      return this.costRepo.save(existing);
    }
    const entity = this.costRepo.create({ action, label, cost });
    return this.costRepo.save(entity);
  }

  async getDefaultModel(): Promise<{ model: string }> {
    const entry = await this.costRepo.findOne({ where: { action: '__config_default_model' } });
    return { model: entry?.label ?? '' };
  }

  async setDefaultModel(model: string): Promise<{ model: string }> {
    let entry = await this.costRepo.findOne({ where: { action: '__config_default_model' } });
    if (entry) {
      entry.label = model;
      await this.costRepo.save(entry);
    } else {
      entry = this.costRepo.create({ action: '__config_default_model', label: model, cost: 0, isActive: false });
      await this.costRepo.save(entry);
    }
    return { model };
  }

  // ─── TENANT COST OVERRIDES ─────────────────────────

  async getTenantCosts(tenantId: string): Promise<TenantCreditCost[]> {
    return this.tenantCostRepo.find({ where: { tenantId }, order: { action: 'ASC' } });
  }

  async upsertTenantCost(tenantId: string, action: string, cost: number): Promise<TenantCreditCost> {
    let existing = await this.tenantCostRepo.findOne({ where: { tenantId, action } });
    if (existing) {
      existing.cost = cost;
      return this.tenantCostRepo.save(existing);
    }
    const entity = this.tenantCostRepo.create({ tenantId, action, cost });
    return this.tenantCostRepo.save(entity);
  }

  async deleteTenantCost(tenantId: string, action: string): Promise<void> {
    await this.tenantCostRepo.delete({ tenantId, action });
  }

  /**
   * Obtiene el costo efectivo de una acción para un tenant.
   * Prioridad: tenant override > global.
   */
  async getEffectiveActionCost(tenantId: string, action: string): Promise<number | null> {
    const tenantCost = await this.tenantCostRepo.findOne({ where: { tenantId, action } });
    if (tenantCost) return tenantCost.cost;
    return this.getActionCost(action);
  }

  async getTenantDefaultModel(tenantId: string): Promise<{ model: string }> {
    const entry = await this.tenantCostRepo.findOne({ where: { tenantId, action: '__config_default_model' } });
    return { model: entry?.label ?? '' };
  }

  async setTenantDefaultModel(tenantId: string, model: string): Promise<{ model: string }> {
    if (!model) {
      await this.tenantCostRepo.delete({ tenantId, action: '__config_default_model' });
      return { model: '' };
    }
    let entry = await this.tenantCostRepo.findOne({ where: { tenantId, action: '__config_default_model' } });
    if (entry) {
      entry.label = model;
      await this.tenantCostRepo.save(entry);
    } else {
      entry = this.tenantCostRepo.create({ tenantId, action: '__config_default_model', label: model, cost: 0 });
      await this.tenantCostRepo.save(entry);
    }
    return { model };
  }

  // ─── RENOVACIÓN MENSUAL (CRON) ─────────────────────

  /**
   * Se ejecuta el primer día de cada mes a las 00:00.
   * Renueva los créditos de todas las cuentas con plan mensual.
   */
  @Cron('0 0 1 * *', { name: 'monthly-credit-renewal' })
  async handleMonthlyRenewal(): Promise<void> {
    this.logger.log('Iniciando renovación mensual de créditos...');

    const plans = await this.planRepo.find({
      where: { type: PlanType.MONTHLY, isActive: true },
    });

    let renewed = 0;
    let errors = 0;

    for (const plan of plans) {
      try {
        await this.renewMonthlyCredits(plan);
        renewed++;
      } catch (err) {
        errors++;
        this.logger.error(
          `Error renovando créditos para tenant ${plan.tenantId}: ${err.message}`,
        );
      }
    }

    this.logger.log(
      `Renovación mensual completada. Renovados: ${renewed}, Errores: ${errors}`,
    );
  }

  private async renewMonthlyCredits(plan: CreditPlan): Promise<void> {
    if (plan.rollover) {
      await this.grantCredits(plan.tenantId, 'plan', plan.monthlyCredits, { source: 'monthly_renewal', description: `Renovación mensual: +${plan.monthlyCredits} créditos` });
    } else {
      await this.setTypeCredits(plan.tenantId, 'plan', plan.monthlyCredits, 'monthly_renewal', `Renovación mensual: ${plan.monthlyCredits} créditos`);
    }
    await this.balanceRepo.update({ tenantId: plan.tenantId }, { lastRenewalAt: new Date() });
  }

  private async grantMonthlyCredits(tenantId: string, amount: number): Promise<void> {
    await this.grantCredits(tenantId, 'plan', amount, { source: 'initial_grant', description: `Créditos iniciales del plan mensual: +${amount}` });
    await this.balanceRepo.update({ tenantId }, { lastRenewalAt: new Date() });
  }
}
