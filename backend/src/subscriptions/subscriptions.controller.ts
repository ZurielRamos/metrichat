import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SuperAdminGuard } from '../auth/super-admin.guard';
import { TenantAccessGuard } from '../auth/tenant-access.guard';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService } from './mercadopago.service';
import { SubscriptionsService, type PlanInput, type PurchaseInput } from './subscriptions.service';
import { CreditPackagesService, type PackageInput } from './credit-packages.service';
import { AutoRenewalService } from './auto-renewal.service';
import { BillingService } from '../billing/billing.service';
import type { CreditType } from '../billing/entities';
import { parseKind, parsePage, parseRange } from '../billing/credit-usage';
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
    return { plans, discounts, rate, payments: { configured: this.mp.configured, sandbox: this.mp.sandbox, autoRenewal: this.mp.subscriptionsConfigured } };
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
    private readonly packages: CreditPackagesService,
  ) {}

  /** Catálogo con los paquetes de créditos activos y la tasa USD → COP del día (referencia para mostrar pesos). */
  @Get()
  @Throttle({ short: { limit: 30, ttl: 60000 } })
  async catalog() {
    const [catalog, rate, packages] = await Promise.all([this.subscriptions.catalog(), this.fx.usdToCop().catch(() => null), this.packages.list(true)]);
    return { ...catalog, rate, packages: packages.map((p) => ({ id: p.id, name: p.name, credits: p.credits, priceUsd: p.priceUsd })) };
  }
}

/** Plan de una cuenta: estado, cotización, compra con Mercado Pago y asignación por superadmin. */
@Controller('tenants/:tenantId/subscription')
@UseGuards(JwtAuthGuard, TenantAccessGuard)
export class TenantSubscriptionController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly renewals: AutoRenewalService,
  ) {}

  @Get()
  async current(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.withRenewal(tenantId);
  }

  private async withRenewal(tenantId: string) {
    const [state, autoRenewal] = await Promise.all([this.subscriptions.current(tenantId), this.renewals.current(tenantId)]);
    return { ...state, autoRenewal, autoRenewEnabled: this.renewals.enabled };
  }

  @Get('catalog')
  catalog() {
    return this.subscriptions.catalog();
  }

  /** Períodos del plan, compras de créditos y usuarios frente al límite. */
  @Get('history')
  history(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.subscriptions.history(tenantId);
  }

  @Get('quote')
  async quote(@Query() q: { planId?: string; period?: string; extraUsers?: string }) {
    const r = await this.subscriptions.quote({ planId: q.planId, period: q.period as PurchaseInput['period'], extraUsers: q.extraUsers === undefined ? 0 : Number(q.extraUsers) });
    return { price: r.price, rate: r.rate, amountCop: r.amountCop, maxUsers: r.plan.maxUsers + r.purchase.extraUsers };
  }

  /** Inicia el pago en Mercado Pago. Devuelve la URL a la que se lleva a la persona. */
  @Post('checkout')
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  checkout(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: Partial<PurchaseInput> & { autoRenew?: boolean }, @Req() req: any) {
    this.subscriptions.assertCanBuy(req.user, tenantId);
    const user = { id: req.user.id, email: req.user.email };
    // Con renovación automática se crea una suscripción de Mercado Pago (solo tarjeta).
    return body?.autoRenew === true ? this.renewals.start(tenantId, body, user) : this.subscriptions.startCheckout(tenantId, body ?? {}, user);
  }

  /** Al volver de autorizar la renovación automática: sincroniza la suscripción y sus cobros. */
  @Post('verify-renewal')
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async verifyRenewal(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: { preapprovalId?: string }) {
    const id = String(body?.preapprovalId ?? '');
    if (!/^[\w-]{1,100}$/.test(id)) throw new BadRequestException('Suscripción inválida');
    const result = await this.renewals.sync(id, tenantId);
    return { result, ...(await this.withRenewal(tenantId)) };
  }

  /** Apaga la renovación automática (el período pagado se mantiene). */
  @Post('auto-renewal/cancel')
  async cancelRenewal(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Req() req: any) {
    this.subscriptions.assertCanBuy(req.user, tenantId);
    await this.renewals.cancel(tenantId);
    return this.withRenewal(tenantId);
  }

  /** Al volver de Mercado Pago: confirma el pago sin esperar la notificación. */
  @Post('verify')
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async verify(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: { paymentId?: string }) {
    await this.subscriptions.processPayment(String(body?.paymentId ?? ''), tenantId);
    return this.withRenewal(tenantId);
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
    private readonly renewals: AutoRenewalService,
    private readonly mp: MercadoPagoService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  @Throttle({ short: { limit: 60, ttl: 60000 } })
  async webhook(@Body() body: any, @Query() query: Record<string, string>, @Req() req: any) {
    const type = String(body?.type ?? query.type ?? query.topic ?? '');
    const id = String(body?.data?.id ?? query['data.id'] ?? query.id ?? '');
    const kinds = ['payment', 'subscription_preapproval', 'preapproval', 'subscription_authorized_payment', 'authorized_payment'];
    if (!kinds.includes(type) || !id) return { ok: true };
    if (!this.mp.verifySignature(req.headers ?? {}, String(query['data.id'] ?? id))) return { ok: false };
    try {
      if (type === 'payment') await this.subscriptions.processPayment(id);
      else if (type.includes('preapproval')) await this.renewals.sync(id);
      else await this.renewals.processAuthorizedPayment(id);
    } catch {
      // Se responde 200 igual: Mercado Pago reintenta y el pago se puede confirmar al volver.
    }
    return { ok: true };
  }
}

/** Conceptos de crédito (prioridad de gasto) y paquetes de créditos (superadmin). */
@Controller('admin/credit-config')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class AdminCreditConfigController {
  constructor(
    private readonly billing: BillingService,
    private readonly packages: CreditPackagesService,
  ) {}

  @Get()
  async get() {
    const [types, packages] = await Promise.all([this.billing.listCreditTypes(), this.packages.list()]);
    return { types, packages };
  }

  @Post('types')
  createType(@Body() body: Partial<CreditType>) {
    return this.billing.saveCreditType(null, body ?? {});
  }

  /** Orden de gasto: { keys: [del primero al último] }. Va antes de :key para no confundirse. */
  @Put('types/order')
  reorder(@Body() body: { keys?: string[] }) {
    return this.billing.reorderCreditTypes(body?.keys ?? []);
  }

  @Patch('types/:key')
  updateType(@Param('key') key: string, @Body() body: Partial<CreditType>) {
    return this.billing.saveCreditType(key, body ?? {});
  }

  @Post('packages')
  createPackage(@Body() body: PackageInput) {
    return this.packages.save(null, body ?? {});
  }

  @Patch('packages/:id')
  updatePackage(@Param('id', ParseUUIDPipe) id: string, @Body() body: PackageInput) {
    return this.packages.save(id, body ?? {});
  }
}

/** Créditos de una cuenta: saldo por concepto, paquetes y compra con Mercado Pago. */
@Controller('tenants/:tenantId/credits')
@UseGuards(JwtAuthGuard, TenantAccessGuard)
export class TenantCreditsController {
  constructor(
    private readonly packages: CreditPackagesService,
    private readonly subscriptions: SubscriptionsService,
    private readonly billing: BillingService,
  ) {}

  @Get()
  overview(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.packages.overview(tenantId);
  }

  /** Movimientos de créditos de la cuenta con filtros (tipo, origen y fechas). */
  @Get('movements')
  movements(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Query('kind') kind?: string,
    @Query('source') source?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const range = parseRange(from, to);
    const page = parsePage(limit, offset);
    const src = String(source ?? '').trim().slice(0, 50) || null;
    return this.billing.listMovements(tenantId, { kind: parseKind(kind), source: src, ...range, ...page });
  }

  /** Resumen del consumo en un rango: total, por origen y por día. */
  @Get('usage')
  usage(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Query('from') from?: string, @Query('to') to?: string) {
    return this.billing.usageSummary(tenantId, parseRange(from, to));
  }

  @Post('checkout')
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  checkout(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: { packageId?: string }, @Req() req: any) {
    this.subscriptions.assertCanBuy(req.user, tenantId);
    return this.packages.startCheckout(tenantId, String(body?.packageId ?? ''), { id: req.user.id, email: req.user.email });
  }

  /** Al volver de Mercado Pago: confirma el pago sin esperar la notificación. */
  @Post('verify')
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  async verify(@Param('tenantId', ParseUUIDPipe) tenantId: string, @Body() body: { paymentId?: string }) {
    const result = await this.subscriptions.processPayment(String(body?.paymentId ?? ''), tenantId);
    return { result, ...(await this.packages.overview(tenantId)) };
  }

  /** Superadmin: entrega créditos de un concepto (regalo, paquete pagado por fuera, etc.). */
  @Post('grant')
  @UseGuards(SuperAdminGuard)
  async grant(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() body: { typeKey?: string; amount?: number; expiresInDays?: number | null; description?: string },
    @Req() req: any,
  ) {
    const types = await this.billing.listCreditTypes();
    const type = types.find((t) => t.key === body?.typeKey);
    if (!type || type.renewsMonthly) throw new BadRequestException('Elige un concepto válido (los créditos del plan llegan solos con el plan)');
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) throw new BadRequestException('La cantidad debe ser mayor que 0');
    const days = body?.expiresInDays == null ? null : Number(body.expiresInDays);
    if (days !== null && (!Number.isInteger(days) || days < 1 || days > 3650)) throw new BadRequestException('La vigencia debe estar entre 1 y 3650 días');
    await this.billing.grantCredits(tenantId, type.key, amount, {
      source: 'admin_grant',
      description: String(body?.description ?? '').trim().slice(0, 200) || `${type.name}: +${amount} créditos`,
      performedBy: req.user?.id ?? null,
      expiresAt: days ? new Date(Date.now() + days * 86_400_000) : undefined,
    });
    return this.billing.getBalanceDetail(tenantId);
  }
}
