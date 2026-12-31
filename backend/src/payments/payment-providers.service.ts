import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter } from 'events';
import { PaymentProvider, PaymentProviderKey, ProviderPayment } from './payment-provider';

/** Pasarelas previstas. Las que no tienen adaptador registrado aparecen como "no disponible". */
const KNOWN: Record<PaymentProviderKey, string> = {
  mercadopago: 'Mercado Pago',
  merchant_of_record: 'Merchant of Record (Paddle, Polar, Lemon Squeezy...)',
  stripe: 'Stripe',
  paypal: 'PayPal',
};

/** Colombia cobra con Mercado Pago; el resto del mundo, con la pasarela internacional configurada. */
const DOMESTIC_COUNTRY = 'CO';

export interface PaymentObservedEvent {
  provider: PaymentProviderKey;
  paymentId: string;
  /** Si quien emite ya consultó el pago, lo incluye para no volver a pedirlo. */
  payment?: ProviderPayment;
}

/**
 * Registro de pasarelas y bus de eventos de pago.
 *
 * - Cada módulo que integra una pasarela registra su adaptador (`register`).
 * - `forCountry` elige la pasarela según el país de la cuenta: CO → Mercado Pago; otro país →
 *   `PAYMENTS_INTERNATIONAL_PROVIDER` (merchant_of_record | stripe | paypal) si está registrada y activa.
 * - Quien procesa un pago avisa con `paymentObserved`; la contabilidad escucha y registra. Así el cobro
 *   no depende de la contabilidad: si esta falla, el pago igual se aplica y la conciliación lo repara.
 */
@Injectable()
export class PaymentProvidersService {
  private readonly logger = new Logger(PaymentProvidersService.name);
  private readonly providers = new Map<PaymentProviderKey, PaymentProvider>();
  private readonly bus = new EventEmitter();

  constructor(private readonly config: ConfigService) {
    this.bus.setMaxListeners(20);
  }

  register(provider: PaymentProvider) {
    this.providers.set(provider.key, provider);
  }

  get(key: PaymentProviderKey): PaymentProvider | null {
    return this.providers.get(key) ?? null;
  }

  /** Pasarela para cobrar a una cuenta de ese país, o null si no hay ninguna disponible. */
  forCountry(country: string | null | undefined): PaymentProvider | null {
    const domestic = !country || country.toUpperCase() === DOMESTIC_COUNTRY;
    const key = domestic ? 'mercadopago' : (String(this.config.get('PAYMENTS_INTERNATIONAL_PROVIDER', '') || '').trim() as PaymentProviderKey);
    const provider = key ? this.get(key) : null;
    return provider?.enabled ? provider : null;
  }

  /** Estado de todas las pasarelas previstas (para el panel). */
  list() {
    const international = String(this.config.get('PAYMENTS_INTERNATIONAL_PROVIDER', '') || '').trim() || null;
    return (Object.keys(KNOWN) as PaymentProviderKey[]).map((key) => {
      const p = this.providers.get(key);
      return {
        key,
        label: p?.label ?? KNOWN[key],
        available: !!p,
        enabled: !!p?.enabled,
        currencies: p?.currencies ?? [],
        role: key === 'mercadopago' ? 'domestic' : key === international ? 'international' : null,
      };
    });
  }

  // ── Eventos ─────────────────────────────────────────────

  paymentObserved(event: PaymentObservedEvent) {
    // Se ejecuta después de responder, para no demorar ni romper el procesamiento del pago.
    setImmediate(() => this.bus.emit('payment', event));
  }

  onPayment(listener: (event: PaymentObservedEvent) => Promise<void>) {
    this.bus.on('payment', (event: PaymentObservedEvent) => {
      listener(event).catch((err) => this.logger.error(`Error al procesar el evento de pago ${event.provider}:${event.paymentId}: ${(err as Error).message}`));
    });
  }
}
