import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Not, Repository } from 'typeorm';
import { BillingService } from '../billing/billing.service';
import { TransactionType } from '../billing/entities';
import { Tenant } from '../tenants/tenant.entity';
import { isTrialLocked } from '../auth/tenant-access.guard';
import { CreditPackage } from './credit-package.entity';
import { CreditPurchase } from './credit-purchase.entity';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService, type MpPayment } from './mercadopago.service';
import { toCop } from './subscription-pricing';

/** Referencia de Mercado Pago de una compra de créditos (las de planes usan el id sin prefijo). */
export const PACKAGE_REF_PREFIX = 'pkg_';

/** Paquetes de ejemplo (más caros por crédito que los planes). Se crean solo si no hay ninguno. */
const SEED_PACKAGES: Array<Partial<CreditPackage>> = [
  { name: '1.000 créditos', credits: 1000, priceUsd: 12, sortOrder: 1 },
  { name: '5.000 créditos', credits: 5000, priceUsd: 50, sortOrder: 2 },
  { name: '15.000 créditos', credits: 15000, priceUsd: 135, sortOrder: 3 },
];

export interface PackageInput {
  name?: string;
  credits?: number;
  priceUsd?: number;
  creditTypeKey?: string;
  isActive?: boolean;
  sortOrder?: number;
}

@Injectable()
export class CreditPackagesService implements OnModuleInit {
  private readonly logger = new Logger(CreditPackagesService.name);

  constructor(
    @InjectRepository(CreditPackage) private readonly packages: Repository<CreditPackage>,
    @InjectRepository(CreditPurchase) private readonly purchases: Repository<CreditPurchase>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly billing: BillingService,
    private readonly fx: ExchangeRateService,
    private readonly mp: MercadoPagoService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      if ((await this.packages.count()) === 0) await this.packages.save(SEED_PACKAGES.map((p) => this.packages.create(p)));
    } catch (err) {
      this.logger.warn(`No se pudieron crear los paquetes iniciales: ${(err as Error).message}`);
    }
  }

  // ─── Configuración (superadmin) ──────────────────────────

  list(activeOnly = false): Promise<CreditPackage[]> {
    return this.packages.find({ where: activeOnly ? { isActive: true } : {}, order: { sortOrder: 'ASC', credits: 'ASC' } });
  }

  async save(id: string | null, input: PackageInput): Promise<CreditPackage> {
    const existing = id ? await this.packages.findOne({ where: { id } }) : null;
    if (id && !existing) throw new NotFoundException('Paquete no encontrado');
    const creating = !existing;
    const out: Partial<CreditPackage> = {};
    if (input.name !== undefined || creating) {
      const name = String(input.name ?? '').trim();
      if (name.length < 2 || name.length > 60) throw new BadRequestException('El nombre debe tener entre 2 y 60 caracteres');
      out.name = name;
    }
    if (input.credits !== undefined || creating) {
      const v = Number(input.credits);
      if (!Number.isInteger(v) || v < 1 || v > 10_000_000) throw new BadRequestException('Los créditos deben ser un entero mayor que 0');
      out.credits = v;
    }
    if (input.priceUsd !== undefined || creating) {
      const v = Number(input.priceUsd);
      if (!Number.isFinite(v) || v <= 0 || v > 100000) throw new BadRequestException('El precio debe ser mayor que 0');
      out.priceUsd = Math.round(v * 100) / 100;
    }
    if (input.creditTypeKey !== undefined) {
      const types = await this.billing.listCreditTypes();
      const t = types.find((x) => x.key === input.creditTypeKey);
      if (!t || t.renewsMonthly) throw new BadRequestException('Elige un concepto de crédito válido (no el del plan)');
      out.creditTypeKey = t.key;
    }
    if (input.sortOrder !== undefined) {
      const v = Number(input.sortOrder);
      if (!Number.isInteger(v) || v < 0 || v > 1000) throw new BadRequestException('El orden debe ser un entero entre 0 y 1000');
      out.sortOrder = v;
    }
    if (input.isActive !== undefined) out.isActive = !!input.isActive;
    return this.packages.save(existing ? Object.assign(existing, out) : this.packages.create(out));
  }

  // ─── Compra (cuenta) ─────────────────────────────────────

  async overview(tenantId: string) {
    const [balance, packages, lastPurchase] = await Promise.all([
      this.billing.getBalanceDetail(tenantId),
      this.list(true),
      this.purchases.findOne({ where: { tenantId }, order: { createdAt: 'DESC' } }),
    ]);
    return { balance, packages, lastPurchase, paymentsEnabled: this.mp.configured };
  }

  async startCheckout(tenantId: string, packageId: string, user: { id: string; email?: string }) {
    if (!this.mp.configured) throw new BadRequestException('Los pagos en línea aún no están disponibles. Escríbenos por WhatsApp para recargar créditos.');
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Cuenta no encontrada');
    if (isTrialLocked(tenant)) throw new BadRequestException('Tu prueba o tu plan terminó. Elige un plan antes de recargar créditos.');
    const pkg = await this.packages.findOne({ where: { id: String(packageId ?? ''), isActive: true } });
    if (!pkg) throw new NotFoundException('Paquete no encontrado');
    const rate = await this.fx.usdToCop();
    const amountCop = toCop(pkg.priceUsd, rate.copPerUsd);
    const purchase = await this.purchases.save(
      this.purchases.create({
        tenantId, packageId: pkg.id, name: pkg.name, credits: pkg.credits, creditTypeKey: pkg.creditTypeKey, priceUsd: pkg.priceUsd,
        amountCop, exchangeRate: rate.copPerUsd, status: 'pending', mpPreferenceId: null, mpPaymentId: null, createdBy: user.id,
      }),
    );
    const base = String(this.config.get('FRONTEND_URL', 'http://localhost:5173')).replace(/\/+$/, '');
    const apiBase = String(this.config.get('PUBLIC_API_URL', `${base}/api`)).replace(/\/+$/, '');
    const pref = await this.mp.createPreference({
      externalReference: `${PACKAGE_REF_PREFIX}${purchase.id}`,
      title: `Metri.chat: ${pkg.name}`,
      amountCop,
      payerEmail: user.email,
      backUrl: `${base}/${tenant.slug}/creditos?pago=creditos`,
      notificationUrl: apiBase.startsWith('https://') ? `${apiBase}/payments/mercadopago/webhook` : null,
    });
    await this.purchases.update(purchase.id, { mpPreferenceId: pref.id });
    return { checkoutUrl: pref.checkoutUrl, purchaseId: purchase.id, amountCop, totalUsd: pkg.priceUsd, rate };
  }

  /** Aplica un pago de Mercado Pago de una compra de créditos. Idempotente. */
  async applyPayment(payment: MpPayment, tenantId?: string) {
    const id = payment.externalReference!.slice(PACKAGE_REF_PREFIX.length);
    const purchase = await this.purchases.findOne({ where: { id } });
    if (!purchase || (tenantId && purchase.tenantId !== tenantId)) throw new NotFoundException('Pago no encontrado');
    if (purchase.status === 'paid') return { status: 'paid' as const, purchase };
    if (payment.status === 'approved') {
      if (payment.currency !== 'COP' || payment.amount + 1 < purchase.amountCop) {
        this.logger.error(`Pago ${payment.id} no coincide con la compra ${purchase.id}: ${payment.amount} ${payment.currency} vs ${purchase.amountCop} COP`);
        await this.purchases.update(purchase.id, { status: 'failed', mpPaymentId: payment.id });
        return { status: 'failed' as const, purchase };
      }
      // Marca primero (condicional) para que dos notificaciones simultáneas no entreguen dos veces.
      const res = await this.purchases.update({ id: purchase.id, status: purchase.status }, { status: 'paid', mpPaymentId: payment.id });
      if (!res.affected) return { status: 'paid' as const, purchase };
      await this.billing.grantCredits(purchase.tenantId, purchase.creditTypeKey, purchase.credits, {
        type: TransactionType.PURCHASE,
        source: 'credit_package',
        referenceId: purchase.id,
        description: `Compra: ${purchase.name}`,
        performedBy: purchase.createdBy,
      });
      this.logger.log(`Paquete ${purchase.name} entregado a ${purchase.tenantId}`);
      return { status: 'paid' as const, purchase: { ...purchase, status: 'paid' as const } };
    }
    if (['rejected', 'cancelled', 'refunded', 'charged_back'].includes(payment.status)) {
      await this.purchases.update(purchase.id, { status: 'failed', mpPaymentId: payment.id });
      return { status: 'failed' as const, purchase };
    }
    return { status: 'pending' as const, purchase };
  }

  /** Compras de la cuenta (sin las que se iniciaron y nunca se pagaron). */
  history(tenantId: string): Promise<CreditPurchase[]> {
    return this.purchases.find({ where: { tenantId, status: Not(In(['pending', 'cancelled'])) }, order: { createdAt: 'DESC' }, take: 50 });
  }

  /** Compras iniciadas y nunca completadas. */
  async cancelStale(now = new Date()): Promise<void> {
    await this.purchases.update({ status: 'pending', createdAt: LessThan(new Date(now.getTime() - 3 * 86_400_000)) }, { status: 'cancelled' });
  }
}
