import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { canManageBilling } from '../users/enums/tenant-role.enum';
import { PaymentProvidersService } from '../payments/payment-providers.service';
import { toProviderPayment } from './mercadopago.provider';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, LessThanOrEqual, Not, Repository } from 'typeorm';
import { BillingService } from '../billing/billing.service';
import { PlanType } from '../billing/entities';
import type { CreatePlanDto } from '../billing/dto';
import { Tenant } from '../tenants/tenant.entity';
import { TrialService } from '../trial/trial.service';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService, type MpPayment } from './mercadopago.service';
import { SettingsService } from './settings.service';
import { SubscriptionPlan } from './subscription-plan.entity';
import {
  BILLING_PERIODS,
  DEFAULT_PERIOD_DISCOUNTS,
  MAX_EXTRA_USERS,
  PERIOD_LABELS,
  PERIOD_MONTHS,
  addMonths,
  isBillingPeriod,
  quotePrice,
  toCop,
  type BillingPeriod,
  type PeriodDiscounts,
} from './subscription-pricing';
import { TenantSubscription } from './tenant-subscription.entity';
import { CreditPackagesService, PACKAGE_REF_PREFIX } from './credit-packages.service';

const DISCOUNTS_KEY = 'billing.periodDiscounts';

/** Planes iniciales (los del sitio web). Se crean solo si la tabla está vacía; se editan en el admin. */
const SEED_PLANS: Array<Partial<SubscriptionPlan>> = [
  { key: 'basico', name: 'Básico', description: 'Para equipos pequeños que buscan funciones de IA básicas', priceUsd: 25, creditsPerMonth: 3000, maxUsers: 2, extraUserPriceUsd: 10, perks: [], sortOrder: 1 },
  { key: 'avanzado', name: 'Avanzado', description: 'Para equipos en desarrollo que buscan automatizar con IA', priceUsd: 57, creditsPerMonth: 10000, maxUsers: 5, extraUserPriceUsd: 10, perks: ['Soporte prioritario'], sortOrder: 2 },
  { key: 'pro', name: 'Pro', description: 'Para equipos consolidados que implementan IA avanzada', priceUsd: 99, creditsPerMonth: 25000, maxUsers: 10, extraUserPriceUsd: 10, perks: ['Implementación y acompañamiento incluidos', 'Soporte prioritario'], isPopular: true, sortOrder: 3 },
];

export interface PlanInput {
  key?: string;
  name?: string;
  description?: string;
  perks?: string[];
  priceUsd?: number;
  creditsPerMonth?: number;
  maxUsers?: number;
  extraUserPriceUsd?: number;
  isActive?: boolean;
  isPopular?: boolean;
  sortOrder?: number;
}

export interface PurchaseInput {
  planId: string;
  period: BillingPeriod;
  extraUsers: number;
}

@Injectable()
export class SubscriptionsService implements OnModuleInit {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    @InjectRepository(SubscriptionPlan) private readonly plans: Repository<SubscriptionPlan>,
    @InjectRepository(TenantSubscription) private readonly subs: Repository<TenantSubscription>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly settings: SettingsService,
    private readonly fx: ExchangeRateService,
    private readonly mp: MercadoPagoService,
    private readonly billing: BillingService,
    private readonly trial: TrialService,
    private readonly config: ConfigService,
    private readonly packages: CreditPackagesService,
    @Optional() private readonly payments?: PaymentProvidersService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      if ((await this.plans.count()) === 0) {
        await this.plans.save(SEED_PLANS.map((p) => this.plans.create(p)));
        this.logger.log('Planes iniciales creados (Básico, Avanzado, Pro)');
      }
    } catch (err) {
      this.logger.warn(`No se pudieron crear los planes iniciales: ${(err as Error).message}`);
    }
  }

  // ─── Configuración (superadmin) ──────────────────────────

  async getDiscounts(): Promise<PeriodDiscounts> {
    return { ...DEFAULT_PERIOD_DISCOUNTS, ...(await this.settings.get<Partial<PeriodDiscounts>>(DISCOUNTS_KEY, {})), monthly: 0 };
  }

  async setDiscounts(input: Partial<PeriodDiscounts>): Promise<PeriodDiscounts> {
    const next = await this.getDiscounts();
    for (const period of BILLING_PERIODS) {
      if (period === 'monthly' || input[period] === undefined) continue;
      const v = Number(input[period]);
      if (!Number.isFinite(v) || v < 0 || v > 90) throw new BadRequestException(`El descuento ${PERIOD_LABELS[period].toLowerCase()} debe estar entre 0 y 90%`);
      next[period] = Math.round(v * 100) / 100;
    }
    return this.settings.set(DISCOUNTS_KEY, next);
  }

  listPlans(): Promise<SubscriptionPlan[]> {
    return this.plans.find({ order: { sortOrder: 'ASC', priceUsd: 'ASC' } });
  }

  async createPlan(input: PlanInput): Promise<SubscriptionPlan> {
    const data = this.validatePlan(input, true);
    if (await this.plans.exists({ where: { key: data.key! } })) throw new BadRequestException('Ya existe un plan con ese identificador');
    return this.plans.save(this.plans.create(data));
  }

  async updatePlan(id: string, input: PlanInput): Promise<SubscriptionPlan> {
    const plan = await this.plans.findOne({ where: { id } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    const data = this.validatePlan(input, false);
    if (data.key && data.key !== plan.key && (await this.plans.exists({ where: { key: data.key } }))) {
      throw new BadRequestException('Ya existe un plan con ese identificador');
    }
    Object.assign(plan, data);
    return this.plans.save(plan);
  }

  private validatePlan(input: PlanInput, creating: boolean): Partial<SubscriptionPlan> {
    const out: Partial<SubscriptionPlan> = {};
    const need = (field: keyof PlanInput) => creating && input[field] === undefined;
    if (input.key !== undefined || creating) {
      const key = String(input.key ?? '').trim().toLowerCase();
      if (!/^[a-z0-9-]{2,40}$/.test(key)) throw new BadRequestException('El identificador usa minúsculas, números y guiones (2 a 40)');
      out.key = key;
    }
    if (input.name !== undefined || creating) {
      const name = String(input.name ?? '').trim();
      if (name.length < 2 || name.length > 60) throw new BadRequestException('El nombre debe tener entre 2 y 60 caracteres');
      out.name = name;
    }
    if (input.description !== undefined) out.description = String(input.description).trim().slice(0, 200);
    if (input.perks !== undefined) {
      if (!Array.isArray(input.perks)) throw new BadRequestException('Los beneficios deben ser una lista');
      out.perks = input.perks.map((p) => String(p).trim()).filter(Boolean).slice(0, 12).map((p) => p.slice(0, 120));
    }
    const money = (field: 'priceUsd' | 'extraUserPriceUsd', label: string) => {
      if (input[field] === undefined) {
        if (need(field)) throw new BadRequestException(`${label} es obligatorio`);
        return;
      }
      const v = Number(input[field]);
      if (!Number.isFinite(v) || v < 0 || v > 100000) throw new BadRequestException(`${label} no es válido`);
      out[field] = Math.round(v * 100) / 100;
    };
    const int = (field: 'creditsPerMonth' | 'maxUsers' | 'sortOrder', label: string, min: number, max: number) => {
      if (input[field] === undefined) {
        if (field !== 'sortOrder' && need(field)) throw new BadRequestException(`${label} es obligatorio`);
        return;
      }
      const v = Number(input[field]);
      if (!Number.isInteger(v) || v < min || v > max) throw new BadRequestException(`${label} debe ser un entero entre ${min} y ${max}`);
      out[field] = v;
    };
    money('priceUsd', 'El precio mensual');
    money('extraUserPriceUsd', 'El precio del usuario adicional');
    int('creditsPerMonth', 'Los créditos por mes', 0, 10_000_000);
    int('maxUsers', 'Los usuarios incluidos', 1, 1000);
    int('sortOrder', 'El orden', 0, 1000);
    if (input.isActive !== undefined) out.isActive = !!input.isActive;
    if (input.isPopular !== undefined) out.isPopular = !!input.isPopular;
    return out;
  }

  // ─── Catálogo y precios ──────────────────────────────────

  /** Planes activos con el precio de cada período (lo usan el sitio web y la app). */
  async catalog() {
    const [plans, discounts] = await Promise.all([this.plans.find({ where: { isActive: true }, order: { sortOrder: 'ASC', priceUsd: 'ASC' } }), this.getDiscounts()]);
    return {
      currency: 'USD',
      discounts,
      periods: BILLING_PERIODS.map((p) => ({ id: p, label: PERIOD_LABELS[p], months: PERIOD_MONTHS[p], discountPercent: discounts[p] })),
      plans: plans.map((plan) => ({
        id: plan.id,
        key: plan.key,
        name: plan.name,
        description: plan.description,
        perks: plan.perks ?? [],
        priceUsd: plan.priceUsd,
        creditsPerMonth: plan.creditsPerMonth,
        maxUsers: plan.maxUsers,
        extraUserPriceUsd: plan.extraUserPriceUsd,
        isPopular: plan.isPopular,
        prices: Object.fromEntries(BILLING_PERIODS.map((p) => [p, quotePrice(plan, p, 0, discounts)])),
      })),
    };
  }

  private parsePurchase(input: Partial<PurchaseInput>): PurchaseInput {
    if (!input?.planId || typeof input.planId !== 'string') throw new BadRequestException('Elige un plan');
    if (!isBillingPeriod(input.period)) throw new BadRequestException('Elige un período de pago válido');
    const extraUsers = input.extraUsers === undefined ? 0 : Number(input.extraUsers);
    if (!Number.isInteger(extraUsers) || extraUsers < 0 || extraUsers > MAX_EXTRA_USERS) {
      throw new BadRequestException(`Los usuarios adicionales deben estar entre 0 y ${MAX_EXTRA_USERS}`);
    }
    return { planId: input.planId, period: input.period, extraUsers };
  }

  /** Precio de una compra (USD) y su equivalente en COP con la tasa del momento. */
  async quote(input: Partial<PurchaseInput>) {
    const p = this.parsePurchase(input);
    const plan = await this.plans.findOne({ where: { id: p.planId, isActive: true } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    const price = quotePrice(plan, p.period, p.extraUsers, await this.getDiscounts());
    const rate = await this.fx.usdToCop();
    return { plan, purchase: p, price, rate, amountCop: toCop(price.totalUsd, rate.copPerUsd) };
  }

  // ─── Estado de la cuenta ─────────────────────────────────

  async current(tenantId: string) {
    const active = await this.subs.find({ where: { tenantId, status: 'active' }, order: { startsAt: 'ASC' } });
    const now = Date.now();
    // La vigente es la que ya empezó; si hay una renovación pagada por adelantado, va después.
    const current = active.find((s) => (s.startsAt?.getTime() ?? 0) <= now) ?? active[0] ?? null;
    const lastPending = await this.subs.findOne({ where: { tenantId, status: In(['pending', 'failed']) }, order: { createdAt: 'DESC' } });
    const endsAt = active.reduce<Date | null>((max, s) => (s.endsAt && (!max || s.endsAt > max) ? s.endsAt : max), null);
    return { current, endsAt, lastPending, paymentsEnabled: this.mp.configured };
  }

  /**
   * Historial de la cuenta: períodos del plan (pagados o asignados), compras de créditos, y el
   * uso de usuarios frente al límite. No incluye los pagos que se iniciaron y nunca se pagaron.
   */
  async history(tenantId: string) {
    const [subscriptions, purchases, members, tenant] = await Promise.all([
      this.subs.find({ where: { tenantId, status: Not(In(['pending', 'cancelled'])) }, order: { createdAt: 'DESC' }, take: 50 }),
      this.packages.history(tenantId),
      this.countMembers(tenantId),
      this.tenants.findOne({ where: { id: tenantId }, select: { id: true, maxAgents: true } }),
    ]);
    return { subscriptions, purchases, members, maxUsers: tenant?.maxAgents ?? null };
  }

  // ─── Asignar (superadmin) y comprar (Mercado Pago) ──────

  async assignByAdmin(tenantId: string, input: Partial<PurchaseInput>, adminId: string | null) {
    const p = this.parsePurchase(input);
    const plan = await this.plans.findOne({ where: { id: p.planId } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    if (!(await this.tenants.exists({ where: { id: tenantId } }))) throw new NotFoundException('Cuenta no encontrada');
    const price = quotePrice(plan, p.period, p.extraUsers, await this.getDiscounts());
    const sub = await this.subs.save(
      this.subs.create({
        tenantId, planId: plan.id, plan, period: p.period, months: PERIOD_MONTHS[p.period], extraUsers: p.extraUsers,
        status: 'pending', source: 'admin', priceUsd: price.totalUsd, amountCop: null, exchangeRate: null,
        startsAt: null, endsAt: null, nextCreditsAt: null, mpPreferenceId: null, mpPaymentId: null, createdBy: adminId,
      }),
    );
    await this.activate(sub);
    return this.current(tenantId);
  }

  async startCheckout(tenantId: string, input: Partial<PurchaseInput>, user: { id: string; email?: string }) {
    if (!this.mp.configured) throw new BadRequestException('Los pagos en línea aún no están disponibles. Escríbenos por WhatsApp para activar tu plan.');
    const { tenant, q, base, notificationUrl } = await this.prepareCheckout(tenantId, input);
    const sub = await this.subs.save(
      this.subs.create({
        tenantId, planId: q.plan.id, plan: q.plan, period: q.purchase.period, months: q.price.months, extraUsers: q.purchase.extraUsers,
        status: 'pending', source: 'mercadopago', priceUsd: q.price.totalUsd, amountCop: q.amountCop, exchangeRate: q.rate.copPerUsd,
        startsAt: null, endsAt: null, nextCreditsAt: null, mpPreferenceId: null, mpPaymentId: null, createdBy: user.id,
      }),
    );
    const extra = q.purchase.extraUsers ? ` + ${q.purchase.extraUsers} usuario(s)` : '';
    const pref = await this.mp.createPreference({
      externalReference: sub.id,
      title: `Metri.chat ${q.plan.name} ${PERIOD_LABELS[q.purchase.period].toLowerCase()}${extra}`,
      amountCop: q.amountCop,
      payerEmail: user.email,
      backUrl: `${base}/${tenant.slug}/plan?pago=resultado`,
      notificationUrl,
    });
    await this.subs.update(sub.id, { mpPreferenceId: pref.id });
    return { checkoutUrl: pref.checkoutUrl, subscriptionId: sub.id, amountCop: q.amountCop, totalUsd: q.price.totalUsd, rate: q.rate };
  }

  /**
   * Procesa un pago de Mercado Pago (desde la notificación o al volver del pago). El pago se
   * consulta siempre a Mercado Pago: no se confía en lo que llega en la notificación.
   * `tenantId` limita la búsqueda cuando la llamada viene de una cuenta.
   */
  async processPayment(paymentId: string, tenantId?: string) {
    if (!/^\d{1,30}$/.test(paymentId)) throw new BadRequestException('Pago inválido');
    const payment = await this.mp.getPayment(paymentId);
    try {
      return await this.applyPayment(payment, tenantId);
    } finally {
      // La contabilidad registra el pago (y sus reembolsos) después de aplicarlo, sin bloquearlo.
      this.payments?.paymentObserved({ provider: 'mercadopago', paymentId: payment.id, payment: toProviderPayment(payment) });
    }
  }

  private async applyPayment(payment: MpPayment, tenantId?: string) {
    if (!payment.externalReference) return { status: 'ignored' as const };
    // Compra de un paquete de créditos.
    if (payment.externalReference.startsWith(PACKAGE_REF_PREFIX)) {
      const r = await this.packages.applyPayment(payment, tenantId);
      return { status: r.status, purchaseId: r.purchase.id };
    }
    const sub = await this.subs.findOne({ where: { id: payment.externalReference } });
    if (!sub || (tenantId && sub.tenantId !== tenantId)) throw new NotFoundException('Pago no encontrado');
    if (sub.status === 'active' || sub.status === 'expired' || sub.status === 'replaced') return { status: sub.status, subscriptionId: sub.id };
    if (payment.status === 'approved') {
      if (payment.currency !== 'COP' || payment.amount + 1 < Number(sub.amountCop ?? 0)) {
        this.logger.error(`Pago ${payment.id} no coincide con la suscripción ${sub.id}: ${payment.amount} ${payment.currency} vs ${sub.amountCop} COP`);
        await this.subs.update(sub.id, { status: 'failed', mpPaymentId: payment.id });
        return { status: 'failed' as const, subscriptionId: sub.id };
      }
      sub.mpPaymentId = payment.id;
      await this.activate(sub);
      return { status: 'active' as const, subscriptionId: sub.id };
    }
    if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(payment.status)) {
      await this.subs.update(sub.id, { status: 'failed', mpPaymentId: payment.id });
      return { status: 'failed' as const, subscriptionId: sub.id };
    }
    return { status: 'pending' as const, subscriptionId: sub.id };
  }

  /**
   * Registra un período pagado fuera del checkout (un cobro de la renovación automática) y lo
   * activa. Idempotente: el mismo pago de Mercado Pago no suma dos períodos.
   */
  async recordPaidPeriod(p: {
    tenantId: string; planId: string; period: BillingPeriod; extraUsers: number; priceUsd: number;
    amountCop: number; exchangeRate: number | null; paymentId: string; autoRenewalId: string; createdBy: string | null;
  }): Promise<TenantSubscription | null> {
    if (await this.subs.exists({ where: { mpPaymentId: p.paymentId } })) return null;
    const plan = await this.plans.findOne({ where: { id: p.planId } });
    if (!plan) throw new NotFoundException('Plan no encontrado');
    const sub = await this.subs.save(
      this.subs.create({
        tenantId: p.tenantId, planId: plan.id, plan, period: p.period, months: PERIOD_MONTHS[p.period], extraUsers: p.extraUsers,
        status: 'pending', source: 'mercadopago', priceUsd: p.priceUsd, amountCop: p.amountCop, exchangeRate: p.exchangeRate,
        startsAt: null, endsAt: null, nextCreditsAt: null, mpPreferenceId: null, mpPaymentId: p.paymentId,
        autoRenewalId: p.autoRenewalId, createdBy: p.createdBy,
      }),
    );
    await this.activate(sub);
    return sub;
  }

  /** Valida y cotiza una compra; la usa también la renovación automática. */
  async prepareCheckout(tenantId: string, input: Partial<PurchaseInput>) {
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Cuenta no encontrada');
    const q = await this.quote(input);
    // Si la cuenta ya tiene más usuarios que los del plan, igual puede comprarlo: conserva a todos
    // sus miembros y solo no puede invitar más hasta agregar usuarios adicionales.
    const base = String(this.config.get('FRONTEND_URL', 'http://localhost:5173')).replace(/\/+$/, '');
    const apiBase = String(this.config.get('PUBLIC_API_URL', `${base}/api`)).replace(/\/+$/, '');
    return { tenant, q, base, notificationUrl: apiBase.startsWith('https://') ? `${apiBase}/payments/mercadopago/webhook` : null };
  }

  /**
   * Activa un período pagado. Si la cuenta ya tiene el mismo plan vigente, el período nuevo se
   * suma al final (renovación). Si cambia de plan o de usuarios, el nuevo empieza ya y reemplaza
   * al anterior (sin prorrateo).
   */
  private async activate(sub: TenantSubscription): Promise<void> {
    const plan = sub.plan ?? (await this.plans.findOneOrFail({ where: { id: sub.planId } }));
    const now = new Date();
    const active = await this.subs.find({ where: { tenantId: sub.tenantId, status: 'active', id: Not(sub.id) }, order: { endsAt: 'DESC' } });
    const latest = active[0];
    const renewal = latest && latest.planId === sub.planId && latest.extraUsers === sub.extraUsers && (latest.endsAt?.getTime() ?? 0) > now.getTime();

    if (renewal) {
      sub.startsAt = latest.endsAt!;
      sub.nextCreditsAt = null; // los créditos los sigue entregando el período vigente hasta que termine
    } else {
      sub.startsAt = now;
      sub.nextCreditsAt = addMonths(now, 1);
      if (active.length) await this.subs.update({ id: In(active.map((s) => s.id)) }, { status: 'replaced' });
      await this.billing.setTypeCredits(sub.tenantId, 'plan', plan.creditsPerMonth, 'plan_credits', `Plan ${plan.name}: ${plan.creditsPerMonth} créditos del mes`, sub.id);
      // Al pasar a un plan pagado vencen los créditos de prueba; los paquetes y regalos se mantienen.
      await this.billing.setTypeCredits(sub.tenantId, 'trial', 0, 'trial_converted', 'Fin de la prueba: la cuenta pasó a un plan pagado', sub.id);
    }
    sub.endsAt = addMonths(sub.startsAt, sub.months);
    sub.status = 'active';
    await this.subs.save(sub);

    // La cuenta sale de la prueba (o del vencimiento) y queda con los límites del plan.
    await this.trial.convert(sub.tenantId);
    await this.tenants.update(sub.tenantId, { planStatus: 'active', trialEndsAt: null, maxAgents: plan.maxUsers + sub.extraUsers });
    // Plan de créditos prepago: los entrega este módulo cada mes desde la fecha de compra.
    await this.billing.createPlan(sub.tenantId, { type: PlanType.PREPAID, monthlyCredits: plan.creditsPerMonth, rollover: false } as CreatePlanDto);
    this.logger.log(`Plan ${plan.name} (${sub.period}) activo para ${sub.tenantId} hasta ${sub.endsAt.toISOString()}`);
  }

  private async countMembers(tenantId: string): Promise<number> {
    const [row] = await this.tenants.manager.query(`SELECT count(*)::int AS n FROM user_tenants WHERE tenant_id = $1 AND status = 'active' AND role <> 'support'`, [tenantId]);
    return row?.n ?? 0;
  }

  /** Solo propietarios y administradores compran el plan de la cuenta. */
  assertCanBuy(user: { isSuperAdmin?: boolean; tenantRoles?: Array<{ tenantId: string; role?: string }> }, tenantId: string): void {
    if (user?.isSuperAdmin) return;
    const role = user?.tenantRoles?.find((tr) => tr.tenantId === tenantId)?.role;
    if (!canManageBilling(role)) throw new ForbiddenException('Solo el propietario o un administrador puede comprar el plan');
  }

  // ─── Cron ────────────────────────────────────────────────

  /** Cada hora: entrega los créditos del mes y vence los períodos terminados. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'subscriptions-maintenance' })
  async maintenance(now = new Date()): Promise<void> {
    const due = await this.subs.find({ where: { status: 'active', nextCreditsAt: LessThanOrEqual(now) } });
    for (const sub of due) {
      try {
        // La siguiente entrega queda en el primer aniversario que aún no pasó.
        let next = sub.nextCreditsAt!;
        while (next <= now) next = addMonths(next, 1);
        if (sub.endsAt && sub.nextCreditsAt! < sub.endsAt) {
          await this.billing.setTypeCredits(sub.tenantId, 'plan', sub.plan.creditsPerMonth, 'plan_credits', `Plan ${sub.plan.name}: ${sub.plan.creditsPerMonth} créditos del mes`, sub.id);
        }
        await this.subs.update(sub.id, { nextCreditsAt: sub.endsAt && next < sub.endsAt ? next : null });
      } catch (err) {
        this.logger.error(`No se pudieron entregar los créditos de ${sub.id}: ${(err as Error).message}`);
      }
    }

    const ended = await this.subs.find({ where: { status: 'active', endsAt: LessThanOrEqual(now) } });
    for (const sub of ended) {
      try {
        await this.subs.update(sub.id, { status: 'expired' });
        // ¿Hay una renovación ya pagada que empieza ahora?
        const next = await this.subs.findOne({ where: { tenantId: sub.tenantId, status: 'active' }, order: { startsAt: 'ASC' } });
        if (next) {
          if (!next.nextCreditsAt) {
            await this.billing.setTypeCredits(next.tenantId, 'plan', next.plan.creditsPerMonth, 'plan_credits', `Plan ${next.plan.name}: ${next.plan.creditsPerMonth} créditos del mes`, next.id);
            await this.subs.update(next.id, { nextCreditsAt: addMonths(next.startsAt ?? now, 1) });
          }
          continue;
        }
        await this.tenants.update(sub.tenantId, { planStatus: 'expired' });
        await this.billing.expirePlanCredits(sub.tenantId, 'plan_expired', `Fin del plan ${sub.plan.name}: vencen {n} créditos del plan`, sub.id);
        this.logger.log(`Plan vencido para la cuenta ${sub.tenantId}`);
      } catch (err) {
        this.logger.error(`No se pudo vencer la suscripción ${sub.id}: ${(err as Error).message}`);
      }
    }

    // Pagos iniciados y nunca completados.
    await this.packages.cancelStale(now);
    await this.subs.update({ status: 'pending', createdAt: LessThan(new Date(now.getTime() - 3 * 86_400_000)) }, { status: 'cancelled' });
  }
}
