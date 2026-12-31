import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

const API = 'https://api.mercadopago.com';

export interface MpPreferenceInput {
  externalReference: string;
  title: string;
  amountCop: number;
  payerEmail?: string;
  backUrl: string;
  notificationUrl: string | null;
}

const isPlaceholder = (token: string) => /^(TEST-|APP_USR-)?[0-]+$/.test(token);

export interface MpPreapproval {
  id: string;
  /** pending | authorized | paused | cancelled */
  status: string;
  externalReference: string | null;
  amount: number;
  nextPaymentDate: Date | null;
}

export interface MpAuthorizedPayment {
  id: string;
  preapprovalId: string;
  /** scheduled | recycling | processed | cancelled (no indica si se pagó: ver payment) */
  status: string;
  amount: number;
  currency: string;
  paymentId: string | null;
  /** Estado del pago asociado: approved, rejected... */
  paymentStatus: string | null;
}

function toAuthorizedPayment(d: any): MpAuthorizedPayment {
  return {
    id: String(d.id),
    preapprovalId: String(d.preapproval_id ?? ''),
    status: String(d.status ?? ''),
    amount: Number(d.transaction_amount),
    currency: String(d.currency_id ?? ''),
    paymentId: d.payment?.id ? String(d.payment.id) : null,
    paymentStatus: d.payment?.status ? String(d.payment.status) : null,
  };
}

export interface MpPayment {
  id: string;
  status: string;
  statusDetail: string;
  externalReference: string | null;
  amount: number;
  currency: string;
  /** Comisiones que paga el vendedor (fee_details con fee_payer = collector). */
  feeAmount?: number;
  /** Impuestos que Mercado Pago retiene al vendedor (charges_details de tipo tax). */
  taxWithheldAmount?: number;
  /** Lo que recibe el vendedor (transaction_details.net_received_amount). */
  netAmount?: number | null;
  approvedAt?: Date | null;
  refunds?: { id: string; amount: number; date: Date | null }[];
  payerEmail?: string | null;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Comisiones e impuestos a cargo del vendedor, a partir de la respuesta de /v1/payments. */
export function mpDeductions(data: any): { fee: number; tax: number } {
  const fee = (Array.isArray(data?.fee_details) ? data.fee_details : [])
    .filter((f: any) => !f?.fee_payer || f.fee_payer === 'collector')
    .reduce((s: number, f: any) => s + num(f?.amount), 0);
  const tax = (Array.isArray(data?.charges_details) ? data.charges_details : [])
    .filter((c: any) => c?.type === 'tax' && (!c?.accounts?.from || c.accounts.from === 'collector'))
    .reduce((s: number, c: any) => s + num(c?.amounts?.original) - num(c?.amounts?.refunded), 0);
  return { fee: Math.round(fee * 100) / 100, tax: Math.round(tax * 100) / 100 };
}

/**
 * Cliente mínimo de Mercado Pago (Checkout Pro): crear la preferencia de pago, leer un pago y
 * validar la firma de las notificaciones. Las credenciales vienen del entorno.
 */
@Injectable()
export class MercadoPagoService {
  private readonly logger = new Logger(MercadoPagoService.name);

  constructor(private readonly config: ConfigService) {}

  private get token(): string {
    return String(this.config.get('MERCADOPAGO_ACCESS_TOKEN', '') || '').trim();
  }

  /** Credencial de la aplicación de Suscripciones (si no hay una propia, la de Checkout Pro). */
  private get subsToken(): string {
    const own = String(this.config.get('MERCADOPAGO_SUBS_ACCESS_TOKEN', '') || '').trim();
    return own && !isPlaceholder(own) ? own : this.token;
  }

  /** Hay credenciales reales (el valor de ejemplo del .env, solo ceros, no cuenta). */
  get configured(): boolean {
    return this.token.length > 0 && !isPlaceholder(this.token);
  }

  /** La renovación automática (Suscripciones) se puede usar. */
  get subscriptionsConfigured(): boolean {
    return this.subsToken.length > 0 && !isPlaceholder(this.subsToken);
  }

  /** Credenciales de prueba: Mercado Pago las entrega con prefijo TEST-. */
  get sandbox(): boolean {
    return this.token.startsWith('TEST-');
  }

  private async call(path: string, init: RequestInit = {}, token = this.token): Promise<any> {
    if (!token || isPlaceholder(token)) throw new ServiceUnavailableException('Los pagos con Mercado Pago aún no están configurados.');
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      this.logger.error(`Mercado Pago ${path} respondió ${res.status}: ${JSON.stringify(data).slice(0, 500)}`);
      throw new BadRequestException('Mercado Pago rechazó la solicitud. Intenta de nuevo.');
    }
    return data;
  }

  async createPreference(input: MpPreferenceInput): Promise<{ id: string; checkoutUrl: string }> {
    const body: Record<string, unknown> = {
      items: [{ id: input.externalReference, title: input.title, quantity: 1, currency_id: 'COP', unit_price: input.amountCop }],
      external_reference: input.externalReference,
      back_urls: { success: input.backUrl, pending: input.backUrl, failure: input.backUrl },
      // Mercado Pago solo acepta volver solo a la tienda con direcciones https públicas.
      ...(input.backUrl.startsWith('https://') ? { auto_return: 'approved' } : {}),
      statement_descriptor: 'METRICHAT',
      ...(input.payerEmail ? { payer: { email: input.payerEmail } } : {}),
      ...(input.notificationUrl ? { notification_url: input.notificationUrl } : {}),
    };
    const data = await this.call('/checkout/preferences', { method: 'POST', body: JSON.stringify(body) });
    const checkoutUrl = this.sandbox ? data.sandbox_init_point || data.init_point : data.init_point;
    return { id: String(data.id), checkoutUrl };
  }

  async getPayment(id: string): Promise<MpPayment> {
    const data = await this.call(`/v1/payments/${encodeURIComponent(id)}`);
    const { fee, tax } = mpDeductions(data);
    return {
      id: String(data.id),
      status: String(data.status),
      statusDetail: String(data.status_detail ?? ''),
      externalReference: data.external_reference ? String(data.external_reference) : null,
      amount: Number(data.transaction_amount),
      currency: String(data.currency_id),
      feeAmount: fee,
      taxWithheldAmount: tax,
      netAmount: data.transaction_details?.net_received_amount != null ? Number(data.transaction_details.net_received_amount) : null,
      approvedAt: data.date_approved ? new Date(data.date_approved) : null,
      refunds: (Array.isArray(data.refunds) ? data.refunds : []).map((r: any) => ({
        id: String(r.id),
        amount: num(r.amount),
        date: r.date_created ? new Date(r.date_created) : null,
      })),
      payerEmail: data.payer?.email ? String(data.payer.email) : null,
    };
  }

  // ─── Suscripciones (renovación automática) ───────────────

  /**
   * Crea una suscripción pendiente: la persona la autoriza con su tarjeta en el init_point y desde
   * ahí Mercado Pago cobra cada `months` meses. El primer cobro se hace al autorizar.
   */
  async createPreapproval(input: { externalReference: string; reason: string; amountCop: number; months: number; payerEmail: string; backUrl: string; notificationUrl: string | null }) {
    // En pruebas Mercado Pago solo acepta como suscriptor a un usuario de prueba (comprador).
    const testPayer = String(this.config.get('MERCADOPAGO_TEST_PAYER_EMAIL', '') || '').trim();
    const body: Record<string, unknown> = {
      reason: input.reason.slice(0, 250),
      external_reference: input.externalReference,
      payer_email: testPayer || input.payerEmail,
      back_url: input.backUrl,
      status: 'pending',
      auto_recurring: { frequency: input.months, frequency_type: 'months', transaction_amount: input.amountCop, currency_id: 'COP' },
      ...(input.notificationUrl ? { notification_url: input.notificationUrl } : {}),
    };
    const data = await this.call('/preapproval', { method: 'POST', body: JSON.stringify(body) }, this.subsToken);
    return { id: String(data.id), checkoutUrl: String(data.init_point) };
  }

  async getPreapproval(id: string): Promise<MpPreapproval> {
    const d = await this.call(`/preapproval/${encodeURIComponent(id)}`, {}, this.subsToken);
    return {
      id: String(d.id),
      status: String(d.status),
      externalReference: d.external_reference ? String(d.external_reference) : null,
      amount: Number(d.auto_recurring?.transaction_amount),
      nextPaymentDate: d.next_payment_date ? new Date(d.next_payment_date) : null,
    };
  }

  /** Cambia el monto de los próximos cobros o el estado (paused, cancelled, authorized). */
  async updatePreapproval(id: string, change: { amountCop?: number; status?: 'paused' | 'cancelled' | 'authorized' }): Promise<void> {
    const body: Record<string, unknown> = {};
    if (change.amountCop !== undefined) body.auto_recurring = { transaction_amount: change.amountCop, currency_id: 'COP' };
    if (change.status) body.status = change.status;
    await this.call(`/preapproval/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) }, this.subsToken);
  }

  /** Un cobro de una suscripción (con el resultado del pago asociado). */
  async getAuthorizedPayment(id: string): Promise<MpAuthorizedPayment> {
    return toAuthorizedPayment(await this.call(`/authorized_payments/${encodeURIComponent(id)}`, {}, this.subsToken));
  }

  async searchAuthorizedPayments(preapprovalId: string): Promise<MpAuthorizedPayment[]> {
    const d = await this.call(`/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}&limit=50`, {}, this.subsToken);
    return (Array.isArray(d?.results) ? d.results : []).map(toAuthorizedPayment);
  }

  /**
   * Valida la cabecera x-signature de una notificación (ts=...,v1=HMAC-SHA256). Si no hay secreto
   * configurado se acepta: de todos modos el pago se consulta a Mercado Pago antes de activar.
   * Se aceptan el secreto de Checkout Pro y, si existe, el de la aplicación de Suscripciones.
   */
  verifySignature(headers: Record<string, unknown>, dataId: string): boolean {
    const secrets = ['MERCADOPAGO_WEBHOOK_SECRET', 'MERCADOPAGO_SUBS_WEBHOOK_SECRET']
      .map((k) => String(this.config.get(k, '') || '').trim())
      .filter(Boolean);
    if (!secrets.length) return true;
    return secrets.some((secret) => this.checkSignature(headers, dataId, secret));
  }

  private checkSignature(headers: Record<string, unknown>, dataId: string, secret: string): boolean {
    const signature = String(headers['x-signature'] ?? '');
    const requestId = String(headers['x-request-id'] ?? '');
    const parts = Object.fromEntries(signature.split(',').map((p) => p.trim().split('=') as [string, string]));
    if (!parts.ts || !parts.v1) return false;
    const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
    const manifest = `id:${id};request-id:${requestId};ts:${parts.ts};`;
    const expected = createHmac('sha256', secret).update(manifest).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(parts.v1);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
