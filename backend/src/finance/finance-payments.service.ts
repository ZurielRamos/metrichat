import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PaymentProviderKey, ProviderPayment, wasCollected } from '../payments/payment-provider';
import { PaymentObservedEvent, PaymentProvidersService } from '../payments/payment-providers.service';
import { FinanceCatalogService } from './finance-catalog.service';
import { EntryOrigin, FinanceLedgerService } from './finance-ledger.service';
import { todayBogota } from './finance-money';

/** A qué venta corresponde un pago. */
export interface PaymentLink {
  kind: 'credit_package' | 'subscription';
  id: string;
  tenantId: string;
  label: string;
  tenantName: string | null;
  /** Monto esperado según la venta, en COP. */
  expectedCop: number;
}

export interface RecordResult {
  status: 'recorded' | 'not_collected' | 'unlinked';
  created: string[];
}

const PROVIDER_LABEL: Record<PaymentProviderKey, string> = {
  mercadopago: 'Mercado Pago',
  merchant_of_record: 'Merchant of Record',
  stripe: 'Stripe',
  paypal: 'PayPal',
};

const bogotaDate = (d: Date | null | undefined) => (d ? todayBogota(d) : todayBogota());
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Convierte los pagos de las pasarelas en movimientos del libro, de forma idempotente:
 *
 *  - Ingreso por el monto cobrado al cliente (suscripción o paquete de créditos), atribuido a la cuenta.
 *  - Egreso por la comisión de la pasarela.
 *  - Egreso por las retenciones de impuestos que practica la pasarela (anticipo de impuestos).
 *  - Egreso por cada reembolso y por un contracargo.
 *
 * Se alimenta de los avisos de pago (webhook y verificación al volver del pago) y de una conciliación
 * diaria que registra lo que falte, incluido el historial anterior al módulo.
 */
@Injectable()
export class FinancePaymentsService implements OnModuleInit {
  private readonly logger = new Logger(FinancePaymentsService.name);
  private reconciling = false;

  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly ledger: FinanceLedgerService,
    private readonly catalog: FinanceCatalogService,
    private readonly providers: PaymentProvidersService,
  ) {}

  onModuleInit() {
    this.providers.onPayment((event) => this.onPayment(event));
  }

  private async onPayment(event: PaymentObservedEvent) {
    const r = await this.record(event);
    if (r.created.length) this.logger.log(`Pago ${event.provider}:${event.paymentId} → ${r.created.join(', ')}`);
  }

  /** Venta a la que corresponde un pago de Mercado Pago (ya aplicado), o null. */
  async findLink(provider: PaymentProviderKey, paymentId: string): Promise<PaymentLink | null> {
    if (provider !== 'mercadopago') return null;
    const rows = await this.ds.query(
      `SELECT 'credit_package' AS kind, p.id, p.tenant_id, p.name AS label, t.name AS tenant_name, p.amount_cop AS expected
         FROM credit_purchases p LEFT JOIN tenants t ON t.id = p.tenant_id
        WHERE p.mp_payment_id = $1 AND p.status = 'paid'
       UNION ALL
       SELECT 'subscription', s.id, s.tenant_id, CONCAT('Plan ', pl.name, ' (', s.period, ')'), t.name, s.amount_cop
         FROM tenant_subscriptions s
         LEFT JOIN subscription_plans pl ON pl.id = s.plan_id
         LEFT JOIN tenants t ON t.id = s.tenant_id
        WHERE s.mp_payment_id = $1 AND s.status IN ('active', 'expired', 'replaced')
       LIMIT 1`,
      [paymentId],
    );
    const r = rows[0];
    if (!r) return null;
    return { kind: r.kind, id: r.id, tenantId: r.tenant_id, label: r.label, tenantName: r.tenant_name, expectedCop: Number(r.expected ?? 0) };
  }

  /** Registra un pago y sus devoluciones. Se puede llamar las veces que sea: no duplica. */
  async record(event: PaymentObservedEvent): Promise<RecordResult> {
    const provider = this.providers.get(event.provider);
    const payment: ProviderPayment | null = event.payment ?? (provider ? await provider.getPayment(event.paymentId) : null);
    if (!payment) throw new Error(`La pasarela ${event.provider} no está disponible`);
    if (!wasCollected(payment)) return { status: 'not_collected', created: [] };
    const link = await this.findLink(event.provider, payment.id);
    if (!link) return { status: 'unlinked', created: [] };

    const created: string[] = [];
    const providerLabel = PROVIDER_LABEL[event.provider];
    const vendor = await this.catalog.ensurePaymentProviderVendor(providerLabel);
    const category = async (code: string) => (await this.catalog.categoryByCode(code)).id;
    const origin = (ref: string): EntryOrigin => ({ source: 'payment_provider', externalProvider: event.provider, externalRef: ref });
    const collectedOn = bogotaDate(payment.approvedAt);
    const who = link.tenantName ? ` · ${link.tenantName}` : '';
    const base = { currency: payment.currency, tenantId: link.tenantId, status: 'posted' };
    const meta = { provider: event.provider, paymentId: payment.id, sale: { kind: link.kind, id: link.id }, net: payment.netAmount, payerEmail: payment.payerEmail };

    // 1. Ingreso por la venta.
    await this.create(
      {
        ...base,
        kind: 'income',
        categoryId: await category(link.kind === 'subscription' ? 'income.subscriptions' : 'income.credit_packages'),
        amount: payment.grossAmount,
        feeAmount: payment.feeAmount || undefined,
        withholdingAmount: payment.taxWithheldAmount || undefined,
        accrualDate: collectedOn,
        documentType: 'receipt',
        documentNumber: `${event.provider}-${payment.id}`.slice(0, 60),
        description: `${link.label}${who}`,
        metadata: meta,
      },
      origin(`payment:${payment.id}`),
      created,
    );

    // 2. Comisión de la pasarela.
    if (payment.feeAmount > 0) {
      await this.create(
        { ...base, kind: 'expense', categoryId: await category('expense.gateway_fees'), vendorId: vendor.id, amount: payment.feeAmount, accrualDate: collectedOn, description: `Comisión ${providerLabel} del pago ${payment.id}${who}`, metadata: meta },
        origin(`fee:${payment.id}`),
        created,
      );
    }

    // 3. Retenciones que practica la pasarela (se descuentan del pago; son un anticipo de impuestos).
    if (payment.taxWithheldAmount > 0) {
      await this.create(
        { ...base, kind: 'expense', categoryId: await category('expense.tax_withholdings'), vendorId: vendor.id, amount: payment.taxWithheldAmount, accrualDate: collectedOn, description: `Retenciones practicadas por ${providerLabel} al pago ${payment.id}`, metadata: meta },
        origin(`tax:${payment.id}`),
        created,
      );
    }

    // 4. Reembolsos (totales o parciales).
    for (const refund of payment.refunds) {
      if (!(refund.amount > 0)) continue;
      await this.create(
        { ...base, kind: 'expense', categoryId: await category('expense.customer_refunds'), amount: refund.amount, accrualDate: bogotaDate(refund.date), description: `Reembolso del pago ${payment.id}${who}`, metadata: { ...meta, refundId: refund.id } },
        origin(`refund:${payment.id}:${refund.id}`),
        created,
      );
    }

    // 5. Contracargo: lo que no se había reembolsado ya.
    if (payment.status === 'charged_back') {
      const refunded = payment.refunds.reduce((s, r) => s + r.amount, 0);
      const amount = round2(payment.grossAmount - refunded);
      if (amount > 0) {
        await this.create(
          { ...base, kind: 'expense', categoryId: await category('expense.customer_refunds'), amount, accrualDate: todayBogota(), description: `Contracargo del pago ${payment.id}${who}`, metadata: meta },
          origin(`chargeback:${payment.id}`),
          created,
        );
      }
    }
    return { status: 'recorded', created };
  }

  /**
   * Registra el movimiento. Si su mes ya está cerrado, lo registra con la fecha de hoy (el hecho se
   * conoció después del cierre) y guarda la fecha original.
   */
  private async create(input: Record<string, unknown>, origin: EntryOrigin, created: string[]) {
    let result: { entry: { entryNumber: string }; created: boolean };
    try {
      result = await this.ledger.createIfAbsent(input, null, origin);
    } catch (err) {
      if (!(err instanceof ConflictException) || !/cerrado/.test(err.message)) throw err;
      result = await this.ledger.createIfAbsent(
        { ...input, accrualDate: todayBogota(), metadata: { ...(input.metadata as object), originalDate: input.accrualDate, closedPeriod: true } },
        null,
        origin,
      );
    }
    if (result.created) created.push(result.entry.entryNumber);
  }

  // ── Conciliación ────────────────────────────────────────

  /** Ventas pagadas con Mercado Pago que aún no tienen su ingreso en el libro. */
  private missingSql(limit: number) {
    return {
      sql: `SELECT mp_payment_id AS payment_id, kind FROM (
              SELECT p.mp_payment_id, 'credit_package' AS kind, p.updated_at AS at FROM credit_purchases p
               WHERE p.status = 'paid' AND p.mp_payment_id IS NOT NULL
              UNION ALL
              SELECT s.mp_payment_id, 'subscription', s.updated_at FROM tenant_subscriptions s
               WHERE s.source = 'mercadopago' AND s.mp_payment_id IS NOT NULL AND s.status IN ('active', 'expired', 'replaced')
            ) sales
            WHERE NOT EXISTS (
              SELECT 1 FROM finance_entries e
               WHERE e.source = 'payment_provider' AND e.external_provider = 'mercadopago' AND e.external_ref = 'payment:' || sales.mp_payment_id
            )
            ORDER BY at ASC LIMIT ${Math.max(1, Math.min(limit, 2000))}`,
    };
  }

  /** Estado de la conciliación: ventas sin registrar y diferencias de monto. */
  async status() {
    const [missing] = await this.ds.query(`SELECT COUNT(*)::int AS n FROM (${this.missingSql(2000).sql}) m`);
    return { missing: missing.n, mismatches: await this.mismatches(), providers: this.providers.list() };
  }

  /** Ingresos registrados cuyo monto no coincide con el de la venta (más de 1 peso de diferencia). */
  private async mismatches() {
    const rows = await this.ds.query(
      `SELECT e.id, e.entry_number, e.amount_base_minor, sales.expected, sales.kind, sales.sale_id, sales.payment_id
         FROM finance_entries e
         JOIN (
           SELECT p.mp_payment_id AS payment_id, p.id AS sale_id, 'credit_package' AS kind, p.amount_cop AS expected FROM credit_purchases p WHERE p.status = 'paid'
           UNION ALL
           SELECT s.mp_payment_id, s.id, 'subscription', s.amount_cop FROM tenant_subscriptions s WHERE s.source = 'mercadopago'
         ) sales ON e.external_ref = 'payment:' || sales.payment_id
        WHERE e.source = 'payment_provider' AND e.external_provider = 'mercadopago' AND e.reverses_entry_id IS NULL
          AND ABS(e.amount_base_minor - ROUND(sales.expected * 100)) > 100
        LIMIT 100`,
    );
    return rows.map((r: any) => ({
      entryId: r.id,
      entryNumber: r.entry_number,
      paymentId: r.payment_id,
      sale: { kind: r.kind, id: r.sale_id },
      recordedMinor: Number(r.amount_base_minor),
      expectedMinor: Math.round(Number(r.expected) * 100),
    }));
  }

  /**
   * Registra las ventas pagadas que falten en el libro (también el historial anterior al módulo).
   * Consulta cada pago a la pasarela para tener la comisión y la fecha reales.
   */
  async reconcile(limit = 200) {
    if (this.reconciling) return { checked: 0, recorded: 0, failed: [] as { paymentId: string; error: string }[], remaining: null as number | null, busy: true };
    this.reconciling = true;
    const failed: { paymentId: string; error: string }[] = [];
    let recorded = 0;
    let checked = 0;
    try {
      const rows: { payment_id: string }[] = await this.ds.query(this.missingSql(limit).sql);
      for (const row of rows) {
        checked++;
        try {
          const r = await this.record({ provider: 'mercadopago', paymentId: row.payment_id });
          if (r.status === 'recorded') recorded++;
          else failed.push({ paymentId: row.payment_id, error: r.status === 'not_collected' ? 'La pasarela no reporta el pago como cobrado' : 'Sin venta asociada' });
        } catch (err) {
          failed.push({ paymentId: row.payment_id, error: (err as Error).message.slice(0, 200) });
        }
      }
    } finally {
      this.reconciling = false;
    }
    const [left] = await this.ds.query(`SELECT COUNT(*)::int AS n FROM (${this.missingSql(2000).sql}) m`);
    return { checked, recorded, failed, remaining: left.n as number, busy: false };
  }

  @Cron('0 0 5 * * *', { name: 'finance-reconcile', timeZone: 'America/Bogota' })
  async nightly() {
    try {
      const r = await this.reconcile(500);
      if (r.recorded || r.failed.length) this.logger.log(`Conciliación: ${r.recorded} registrados, ${r.failed.length} con error, ${r.remaining} pendientes`);
    } catch (err) {
      this.logger.error(`Conciliación falló: ${(err as Error).message}`);
    }
  }
}
