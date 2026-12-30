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

export interface MpPayment {
  id: string;
  status: string;
  statusDetail: string;
  externalReference: string | null;
  amount: number;
  currency: string;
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

  /** Hay credenciales reales (el valor de ejemplo del .env, solo ceros, no cuenta). */
  get configured(): boolean {
    return this.token.length > 0 && !/^(TEST-|APP_USR-)?[0-]+$/.test(this.token);
  }

  /** Credenciales de prueba: Mercado Pago las entrega con prefijo TEST-. */
  get sandbox(): boolean {
    return this.token.startsWith('TEST-');
  }

  private async call(path: string, init: RequestInit = {}): Promise<any> {
    if (!this.configured) throw new ServiceUnavailableException('Los pagos con Mercado Pago aún no están configurados.');
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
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
      auto_return: 'approved',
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
    return {
      id: String(data.id),
      status: String(data.status),
      statusDetail: String(data.status_detail ?? ''),
      externalReference: data.external_reference ? String(data.external_reference) : null,
      amount: Number(data.transaction_amount),
      currency: String(data.currency_id),
    };
  }

  /**
   * Valida la cabecera x-signature de una notificación (ts=...,v1=HMAC-SHA256). Si no hay secreto
   * configurado se acepta: de todos modos el pago se consulta a Mercado Pago antes de activar.
   */
  verifySignature(headers: Record<string, unknown>, dataId: string): boolean {
    const secret = String(this.config.get('MERCADOPAGO_WEBHOOK_SECRET', '') || '').trim();
    if (!secret) return true;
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
