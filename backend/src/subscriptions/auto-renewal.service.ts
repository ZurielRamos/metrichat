import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual, Not, Repository } from 'typeorm';
import { PaymentProvidersService } from '../payments/payment-providers.service';
import { AutoRenewal } from './auto-renewal.entity';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService, type MpAuthorizedPayment, type MpPreapproval } from './mercadopago.service';
import { PERIOD_LABELS, toCop } from './subscription-pricing';
import { SubscriptionsService, type PurchaseInput } from './subscriptions.service';

/** Referencia de Mercado Pago de una renovación automática. */
export const RENEWAL_REF_PREFIX = 'ren_';

const LIVE: AutoRenewal['status'][] = ['pending', 'authorized', 'paused'];

/**
 * Renovación automática del plan con Suscripciones de Mercado Pago. Es opcional: la persona la
 * elige al pagar. Mercado Pago cobra a la tarjeta cada período; cada cobro aprobado suma un
 * período al plan. El precio queda fijo en USD y el monto en COP se ajusta a la TRM antes de
 * cada cobro.
 */
@Injectable()
export class AutoRenewalService {
  private readonly logger = new Logger(AutoRenewalService.name);

  constructor(
    @InjectRepository(AutoRenewal) private readonly renewals: Repository<AutoRenewal>,
    private readonly subscriptions: SubscriptionsService,
    private readonly mp: MercadoPagoService,
    private readonly fx: ExchangeRateService,
    @Optional() private readonly payments?: PaymentProvidersService,
  ) {}

  get enabled(): boolean {
    return this.mp.subscriptionsConfigured;
  }

  /** La renovación vigente de la cuenta (la más reciente que no está cancelada). */
  current(tenantId: string): Promise<AutoRenewal | null> {
    return this.renewals.findOne({ where: { tenantId, status: In(LIVE) }, order: { createdAt: 'DESC' } });
  }

  /** Crea la suscripción en Mercado Pago y devuelve la URL donde la persona autoriza su tarjeta. */
  async start(tenantId: string, input: Partial<PurchaseInput>, user: { id: string; email?: string }) {
    if (!this.enabled) throw new BadRequestException('La renovación automática aún no está disponible. Paga el período sin renovación automática.');
    if (!user.email) throw new BadRequestException('Tu usuario no tiene correo: lo necesita Mercado Pago para la suscripción.');
    const { tenant, q, base, notificationUrl } = await this.subscriptions.prepareCheckout(tenantId, input);
    // Las que se iniciaron y nunca se autorizaron ya no sirven.
    await this.renewals.update({ tenantId, status: 'pending' }, { status: 'cancelled', cancelledAt: new Date() });
    const renewal = await this.renewals.save(
      this.renewals.create({
        tenantId, planId: q.plan.id, plan: q.plan, period: q.purchase.period, months: q.price.months, extraUsers: q.purchase.extraUsers,
        priceUsd: q.price.totalUsd, amountCop: q.amountCop, status: 'pending', mpPreapprovalId: null, nextChargeAt: null,
        payerEmail: user.email, createdBy: user.id, cancelledAt: null,
      }),
    );
    const extra = q.purchase.extraUsers ? ` + ${q.purchase.extraUsers} usuario(s)` : '';
    const pre = await this.mp.createPreapproval({
      externalReference: `${RENEWAL_REF_PREFIX}${renewal.id}`,
      reason: `Metri.chat ${q.plan.name} ${PERIOD_LABELS[q.purchase.period].toLowerCase()}${extra}`,
      amountCop: q.amountCop,
      months: q.price.months,
      payerEmail: user.email,
      backUrl: `${base}/${tenant.slug}/plan?pago=renovacion`,
      notificationUrl,
    });
    await this.renewals.update(renewal.id, { mpPreapprovalId: pre.id });
    return { checkoutUrl: pre.checkoutUrl, autoRenewalId: renewal.id, amountCop: q.amountCop, totalUsd: q.price.totalUsd, rate: q.rate, autoRenew: true };
  }

  private async byPreapproval(pre: MpPreapproval): Promise<AutoRenewal | null> {
    const byId = await this.renewals.findOne({ where: { mpPreapprovalId: pre.id } });
    if (byId) return byId;
    const ref = pre.externalReference?.startsWith(RENEWAL_REF_PREFIX) ? pre.externalReference.slice(RENEWAL_REF_PREFIX.length) : null;
    return ref ? this.renewals.findOne({ where: { id: ref } }) : null;
  }

  /**
   * Trae de Mercado Pago el estado de la suscripción y sus cobros, y aplica los cobros aprobados.
   * Lo usan la notificación de Mercado Pago y la vuelta desde la autorización.
   */
  async sync(preapprovalId: string, tenantId?: string) {
    const pre = await this.mp.getPreapproval(preapprovalId);
    const renewal = await this.byPreapproval(pre);
    if (!renewal || (tenantId && renewal.tenantId !== tenantId)) throw new NotFoundException('Suscripción no encontrada');
    if (renewal.status !== 'cancelled' || pre.status === 'cancelled') {
      const status = (['pending', 'authorized', 'paused', 'cancelled'].includes(pre.status) ? pre.status : renewal.status) as AutoRenewal['status'];
      await this.renewals.update(renewal.id, {
        status,
        mpPreapprovalId: pre.id,
        nextChargeAt: pre.nextPaymentDate,
        ...(status === 'cancelled' && !renewal.cancelledAt ? { cancelledAt: new Date() } : {}),
      });
      renewal.status = status;
    }
    // Una sola renovación activa por cuenta: al autorizar una nueva se cancela la anterior.
    if (renewal.status === 'authorized') {
      const older = await this.renewals.find({ where: { tenantId: renewal.tenantId, status: In(['authorized', 'paused']), id: Not(renewal.id) } });
      for (const o of older) await this.cancelOne(o, 'reemplazada por una nueva renovación');
    }
    let charged = 0;
    for (const ap of await this.mp.searchAuthorizedPayments(pre.id)) {
      if (await this.applyCharge(renewal, ap)) charged++;
    }
    return { status: renewal.status, charged };
  }

  /** Notificación de un cobro de la suscripción. */
  async processAuthorizedPayment(id: string) {
    const ap = await this.mp.getAuthorizedPayment(id);
    const renewal = await this.renewals.findOne({ where: { mpPreapprovalId: ap.preapprovalId } });
    if (!renewal) return { status: 'ignored' as const };
    return { status: (await this.applyCharge(renewal, ap)) ? ('applied' as const) : ('skipped' as const) };
  }

  /** Suma un período por cada cobro aprobado (una sola vez por pago). */
  private async applyCharge(renewal: AutoRenewal, ap: MpAuthorizedPayment): Promise<boolean> {
    if (ap.paymentStatus !== 'approved' || !ap.paymentId) return false;
    if (ap.currency !== 'COP' || !(ap.amount > 0)) {
      this.logger.error(`Cobro ${ap.id} de la renovación ${renewal.id} con moneda o monto inválido: ${ap.amount} ${ap.currency}`);
      return false;
    }
    const sub = await this.subscriptions.recordPaidPeriod({
      tenantId: renewal.tenantId, planId: renewal.planId, period: renewal.period, extraUsers: renewal.extraUsers,
      priceUsd: renewal.priceUsd, amountCop: ap.amount, exchangeRate: Math.round((ap.amount / renewal.priceUsd) * 10000) / 10000,
      paymentId: ap.paymentId, autoRenewalId: renewal.id, createdBy: renewal.createdBy,
    });
    if (sub) {
      this.logger.log(`Renovación automática ${renewal.id}: cobro ${ap.paymentId} aplicado a ${renewal.tenantId}`);
      // La contabilidad consulta el pago (comisión y fecha) y lo registra.
      this.payments?.paymentObserved({ provider: 'mercadopago', paymentId: ap.paymentId });
    }
    return !!sub;
  }

  /** La cuenta apaga la renovación automática. El período ya pagado se mantiene. */
  async cancel(tenantId: string) {
    const renewal = await this.current(tenantId);
    if (!renewal) throw new NotFoundException('La cuenta no tiene renovación automática');
    await this.cancelOne(renewal, 'cancelada por la cuenta');
    return { status: 'cancelled' as const };
  }

  private async cancelOne(renewal: AutoRenewal, reason: string) {
    if (renewal.mpPreapprovalId) {
      try {
        await this.mp.updatePreapproval(renewal.mpPreapprovalId, { status: 'cancelled' });
      } catch (err) {
        // Si Mercado Pago ya la canceló (o la pendiente venció) igual se cancela aquí.
        this.logger.warn(`No se pudo cancelar en Mercado Pago la suscripción ${renewal.mpPreapprovalId}: ${(err as Error).message}`);
      }
    }
    await this.renewals.update(renewal.id, { status: 'cancelled', cancelledAt: new Date() });
    this.logger.log(`Renovación automática ${renewal.id} ${reason}`);
  }

  /**
   * Cada día: a las renovaciones con cobro en los próximos 3 días se les ajusta el monto en COP a
   * la TRM vigente (el precio en USD no cambia). Solo si la diferencia es de 1% o más.
   */
  @Cron(CronExpression.EVERY_DAY_AT_6AM, { name: 'auto-renewal-fx' })
  async adjustAmounts(now = new Date()): Promise<void> {
    if (!this.enabled) return;
    const soon = new Date(now.getTime() + 3 * 86_400_000);
    const due = await this.renewals.find({ where: { status: 'authorized', nextChargeAt: LessThanOrEqual(soon) } });
    if (!due.length) return;
    const rate = await this.fx.usdToCop();
    for (const r of due) {
      const amountCop = toCop(r.priceUsd, rate.copPerUsd);
      if (Math.abs(amountCop - r.amountCop) / Math.max(1, r.amountCop) < 0.01) continue;
      try {
        await this.mp.updatePreapproval(r.mpPreapprovalId!, { amountCop });
        await this.renewals.update(r.id, { amountCop });
        this.logger.log(`Renovación ${r.id}: monto ajustado a ${amountCop} COP (TRM ${rate.copPerUsd})`);
      } catch (err) {
        this.logger.error(`No se pudo ajustar el monto de la renovación ${r.id}: ${(err as Error).message}`);
      }
    }
  }
}
