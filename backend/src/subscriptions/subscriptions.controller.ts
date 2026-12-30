import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/super-admin.guard';
import { TenantAccessGuard } from '../auth/tenant-access.guard';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService } from './mercadopago.service';
import { SubscriptionsService, type PlanInput, type PurchaseInput } from './subscriptions.service';
import type { PeriodDiscounts } from './subscription-pricing';

/** Configuración de planes y descuentos (superadmin). */
@Controller('admin/billing-plans')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class AdminPlansController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly fx: ExchangeRateService,
    private readonly mp: MercadoPagoService,
  ) {}

  @Get()
  async list() {
    const [plans, discounts] = await Promise.all([this.subscriptions.listPlans(), this.subscriptions.getDiscounts()]);
    const rate = await this.fx.usdToCop().catch(() => null);
    return { plans, discounts, rate, payments: { configured: this.mp.configured, sandbox: this.mp.sandbox } };
  }

  @Post()
  create(@Body() body: PlanInput) {
    return this.subscriptions.createPlan(body ?? {});
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: PlanInput) {
    return this.subscriptions.updatePlan(id, body ?? {});
  }

  @Put('discounts')
  discounts(@Body() body: Partial<PeriodDiscounts>) {
    return this.subscriptions.setDiscounts(body ?? {});
  }
}

/** Planes y precios públicos: los usa el sitio web. */
@Controller('public/plans')
export class PublicPlansController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly fx: ExchangeRateService,
  ) {}

  /** Catálogo con la tasa USD → COP del día (referencia para mostrar pesos). */
  @Get()
  @Throttle({ short: { limit: 30, ttl: 60000 } })
  async catalog() {
    const [catalog, rate] = await Promise.all([this.subscriptions.catalog(), this.fx.usdToCop().catch(() => null)]);
    return { ...catalog, rate };
  }
}

/** Plan de una cuenta: estado, cotización, compra con Mercado Pago y asignación por superadmin. */
@Controller('tenants/:tenantId/subscription')
@UseGuards(JwtAuthGuard, TenantAccessGuard)
export class TenantSubscriptionController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  current(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.subscriptions.current(tenantId);
  }

  @Get('catalog')
  catalog() {
    return this.subscriptions.catalog();
  }

  @Get('quote')
  async quote(@Query() q: { planId?: string; period?: string; extraUsers?: string }) {
    const r = await this.subscriptions.quote({ planId: q.planId, period: q.period as PurchaseInput['period'], extraUsers: q.extraUsers === undefined ? 0 : Number(q.extraUsers) });
    return { price: r.price, rate: r.rate, amountCop: r.amountCop, maxUsers: r.plan.maxUsers + r.purchase.extraUsers };
  }

  /** Inicia el pago en Mercado Pago. Devuelve la URL a la que se lleva a la persona. */
  @Post('checkout')
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  checkout(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: Partial<PurchaseInput>, @Req() req: any) {
    this.subscriptions.assertCanBuy(req.user, tenantId);
    return this.subscriptions.startCheckout(tenantId, body ?? {}, { id: req.user.id, email: req.user.email });
  }

  /** Al volver de Mercado Pago: confirma el pago sin esperar la notificación. */
  @Post('verify')
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async verify(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: { paymentId?: string }) {
    await this.subscriptions.processPayment(String(body?.paymentId ?? ''), tenantId);
    return this.subscriptions.current(tenantId);
  }

  /** Superadmin: asigna un plan sin pago (convenios, pagos por fuera, cortesías). */
  @Post()
  @UseGuards(SuperAdminGuard)
  assign(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: Partial<PurchaseInput>, @Req() req: any) {
    return this.subscriptions.assignByAdmin(tenantId, body ?? {}, req.user?.id ?? null);
  }
}

/** Notificaciones de Mercado Pago (públicas; el pago se verifica consultando a Mercado Pago). */
@Controller('payments/mercadopago')
export class MercadoPagoWebhookController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly mp: MercadoPagoService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  @Throttle({ short: { limit: 60, ttl: 60000 } })
  async webhook(@Body() body: any, @Query() query: Record<string, string>, @Req() req: any) {
    const type = String(body?.type ?? query.type ?? query.topic ?? '');
    const id = String(body?.data?.id ?? query['data.id'] ?? query.id ?? '');
    if (type !== 'payment' || !id) return { ok: true };
    if (!this.mp.verifySignature(req.headers ?? {}, String(query['data.id'] ?? id))) return { ok: false };
    try {
      await this.subscriptions.processPayment(id);
    } catch {
      // Se responde 200 igual: Mercado Pago reintenta y el pago se puede confirmar al volver.
    }
    return { ok: true };
  }
}
