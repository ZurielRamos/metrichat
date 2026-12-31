/**
 * Contrato común de las pasarelas de pago. Cada pasarela (Mercado Pago, un Merchant of Record,
 * Stripe, PayPal) se adapta a esta forma, así la contabilidad, los créditos y los planes no dependen
 * de cuál cobró.
 */
export type PaymentProviderKey = 'mercadopago' | 'merchant_of_record' | 'stripe' | 'paypal';

/** Estado normalizado de un pago. `refunded`, `charged_back` e `in_mediation` implican que se cobró antes. */
export type ProviderPaymentStatus = 'approved' | 'pending' | 'rejected' | 'cancelled' | 'refunded' | 'charged_back' | 'in_mediation' | 'other';

export interface ProviderRefund {
  id: string;
  /** En la moneda del pago (unidad mayor, p. ej. pesos). */
  amount: number;
  date: Date | null;
}

export interface ProviderPayment {
  provider: PaymentProviderKey;
  id: string;
  status: ProviderPaymentStatus;
  /** Estado tal como lo reporta la pasarela. */
  rawStatus: string;
  currency: string;
  /** Monto cobrado al cliente (unidad mayor). */
  grossAmount: number;
  /** Comisiones que la pasarela descontó al vendedor. */
  feeAmount: number;
  /** Lo que llega a la cuenta del vendedor. */
  netAmount: number | null;
  /** Impuestos retenidos por la pasarela (un Merchant of Record cobra y paga el IVA del cliente). */
  taxWithheldAmount: number;
  approvedAt: Date | null;
  refunds: ProviderRefund[];
  externalReference: string | null;
  payerEmail: string | null;
}

export interface CheckoutRequest {
  externalReference: string;
  title: string;
  amount: number;
  currency: string;
  payerEmail?: string;
  backUrl: string;
  notificationUrl: string | null;
}

export interface PaymentProvider {
  readonly key: PaymentProviderKey;
  readonly label: string;
  /** Monedas en que puede cobrar. */
  readonly currencies: string[];
  /** Hay credenciales y se puede usar. */
  readonly enabled: boolean;
  /** Inicia un pago y devuelve la dirección donde la persona paga. */
  createCheckout(input: CheckoutRequest): Promise<{ id: string; checkoutUrl: string }>;
  /** Consulta un pago en la pasarela (nunca se confía en lo que llega por la notificación). */
  getPayment(id: string): Promise<ProviderPayment>;
}

export const COLLECTED_STATUSES: ProviderPaymentStatus[] = ['approved', 'refunded', 'charged_back', 'in_mediation'];

/** El dinero llegó a cobrarse (aunque después se haya devuelto). */
export const wasCollected = (p: Pick<ProviderPayment, 'status'>) => COLLECTED_STATUSES.includes(p.status);
