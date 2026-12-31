import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckoutRequest, PaymentProvider, ProviderPayment, ProviderPaymentStatus } from '../payments/payment-provider';
import { PaymentProvidersService } from '../payments/payment-providers.service';
import { MercadoPagoService, MpPayment } from './mercadopago.service';

const STATUS: Record<string, ProviderPaymentStatus> = {
  approved: 'approved',
  authorized: 'pending',
  pending: 'pending',
  in_process: 'pending',
  rejected: 'rejected',
  cancelled: 'cancelled',
  refunded: 'refunded',
  charged_back: 'charged_back',
  in_mediation: 'in_mediation',
};

/** Pago de Mercado Pago en la forma común de las pasarelas. */
export function toProviderPayment(p: MpPayment): ProviderPayment {
  return {
    provider: 'mercadopago',
    id: p.id,
    status: STATUS[p.status] ?? 'other',
    rawStatus: p.status,
    currency: p.currency,
    grossAmount: p.amount,
    feeAmount: p.feeAmount ?? 0,
    netAmount: p.netAmount ?? null,
    taxWithheldAmount: p.taxWithheldAmount ?? 0,
    approvedAt: p.approvedAt ?? null,
    refunds: p.refunds ?? [],
    externalReference: p.externalReference,
    payerEmail: p.payerEmail ?? null,
  };
}

/** Adaptador de Mercado Pago (Colombia, COP) al contrato común de pasarelas. */
@Injectable()
export class MercadoPagoProvider implements PaymentProvider, OnModuleInit {
  readonly key = 'mercadopago' as const;
  readonly label = 'Mercado Pago';
  readonly currencies = ['COP'];

  constructor(
    private readonly mp: MercadoPagoService,
    private readonly registry: PaymentProvidersService,
  ) {}

  onModuleInit() {
    this.registry.register(this);
  }

  get enabled(): boolean {
    return this.mp.configured;
  }

  createCheckout(input: CheckoutRequest) {
    if (input.currency !== 'COP') throw new Error('Mercado Pago Colombia solo cobra en COP');
    return this.mp.createPreference({
      externalReference: input.externalReference,
      title: input.title,
      amountCop: input.amount,
      payerEmail: input.payerEmail,
      backUrl: input.backUrl,
      notificationUrl: input.notificationUrl,
    });
  }

  async getPayment(id: string): Promise<ProviderPayment> {
    return toProviderPayment(await this.mp.getPayment(id));
  }
}
