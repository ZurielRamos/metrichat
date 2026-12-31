import { ConfigService } from '@nestjs/config';
import { PaymentProvidersService } from './payment-providers.service';
import { PaymentProvider } from './payment-provider';
import { mpDeductions } from '../subscriptions/mercadopago.service';
import { toProviderPayment } from '../subscriptions/mercadopago.provider';

const fake = (key: PaymentProvider['key'], enabled = true): PaymentProvider => ({
  key,
  label: key,
  currencies: ['USD'],
  enabled,
  createCheckout: jest.fn(),
  getPayment: jest.fn(),
});

describe('PaymentProvidersService', () => {
  it('Colombia cobra con Mercado Pago y el resto con la pasarela internacional', () => {
    const svc = new PaymentProvidersService(new ConfigService({ PAYMENTS_INTERNATIONAL_PROVIDER: 'stripe' }));
    svc.register(fake('mercadopago'));
    expect(svc.forCountry('CO')?.key).toBe('mercadopago');
    expect(svc.forCountry(null)?.key).toBe('mercadopago');
    expect(svc.forCountry('MX')).toBeNull(); // stripe aún no está registrada
    svc.register(fake('stripe', false));
    expect(svc.forCountry('MX')).toBeNull(); // registrada pero sin credenciales
    svc.register(fake('stripe'));
    expect(svc.forCountry('mx')?.key).toBe('stripe');
    expect(svc.list().find((p) => p.key === 'stripe')).toMatchObject({ role: 'international', enabled: true });
  });

  it('sin pasarela internacional configurada no ofrece cobro fuera de Colombia', () => {
    const svc = new PaymentProvidersService(new ConfigService({}));
    svc.register(fake('mercadopago'));
    expect(svc.forCountry('US')).toBeNull();
  });

  it('un error de quien escucha no rompe el aviso', async () => {
    const svc = new PaymentProvidersService(new ConfigService({}));
    const seen: string[] = [];
    svc.onPayment(async () => {
      throw new Error('falló');
    });
    svc.onPayment(async (e) => {
      seen.push(e.paymentId);
    });
    expect(() => svc.paymentObserved({ provider: 'mercadopago', paymentId: '1' })).not.toThrow();
    await new Promise((r) => setImmediate(r));
    expect(seen).toEqual(['1']);
  });
});

describe('Mercado Pago normalizado', () => {
  it('suma solo las comisiones e impuestos a cargo del vendedor', () => {
    const d = mpDeductions({
      fee_details: [
        { type: 'mercadopago_fee', amount: 1500.25, fee_payer: 'collector' },
        { type: 'financing_fee', amount: 900, fee_payer: 'payer' },
      ],
      charges_details: [
        { type: 'tax', accounts: { from: 'collector' }, amounts: { original: 300, refunded: 50 } },
        { type: 'fee', accounts: { from: 'collector' }, amounts: { original: 1500.25 } },
      ],
    });
    expect(d).toEqual({ fee: 1500.25, tax: 250 });
    expect(mpDeductions({})).toEqual({ fee: 0, tax: 0 });
  });

  it('traduce los estados', () => {
    const base = { id: '1', statusDetail: '', externalReference: null, amount: 10, currency: 'COP' };
    expect(toProviderPayment({ ...base, status: 'approved' }).status).toBe('approved');
    expect(toProviderPayment({ ...base, status: 'in_process' }).status).toBe('pending');
    expect(toProviderPayment({ ...base, status: 'charged_back' }).status).toBe('charged_back');
    expect(toProviderPayment({ ...base, status: 'raro' })).toMatchObject({ status: 'other', feeAmount: 0, refunds: [] });
  });
});
