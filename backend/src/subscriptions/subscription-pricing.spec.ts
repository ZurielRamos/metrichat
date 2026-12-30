import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_PERIOD_DISCOUNTS, addMonths, quotePrice, toCop } from './subscription-pricing';
import { MercadoPagoService } from './mercadopago.service';

describe('quotePrice', () => {
  const plan = { priceUsd: 25, extraUserPriceUsd: 10 };
  it('mensual sin descuento', () => {
    expect(quotePrice(plan, 'monthly', 0, DEFAULT_PERIOD_DISCOUNTS)).toMatchObject({ months: 1, totalUsd: 25, perMonthUsd: 25, savingsUsd: 0 });
  });
  it('aplica el descuento del período sobre el total', () => {
    expect(quotePrice(plan, 'quarterly', 0, DEFAULT_PERIOD_DISCOUNTS)).toMatchObject({ months: 3, discountPercent: 10, totalUsd: 67.5, perMonthUsd: 22.5, savingsUsd: 7.5 });
    expect(quotePrice(plan, 'annual', 0, DEFAULT_PERIOD_DISCOUNTS)).toMatchObject({ months: 12, discountPercent: 33, totalUsd: 201, perMonthUsd: 16.75 });
  });
  it('suma los usuarios adicionales con el mismo descuento', () => {
    expect(quotePrice(plan, 'semiannual', 2, DEFAULT_PERIOD_DISCOUNTS)).toMatchObject({ monthlyListUsd: 45, totalUsd: 216, perMonthUsd: 36 });
  });
  it('convierte a pesos redondeando hacia arriba', () => {
    expect(toCop(25, 3466.66)).toBe(86667);
  });
  it('suma meses de calendario sin pasarse de fin de mes', () => {
    expect(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString()).toBe('2027-02-28T10:00:00.000Z');
    expect(addMonths(new Date('2026-12-30T10:00:00Z'), 12).toISOString()).toBe('2027-12-30T10:00:00.000Z');
  });
});

describe('MercadoPagoService', () => {
  // ConfigService también lee process.env: se aíslan las credenciales del .env local.
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => {
    for (const k of Object.keys(process.env).filter((k) => k.startsWith('MERCADOPAGO_'))) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });
  afterAll(() => Object.assign(process.env, saved));
  const svc = (env: Record<string, string>) => new MercadoPagoService(new ConfigService(env));
  it('las credenciales de ejemplo no cuentan como configuradas', () => {
    expect(svc({ MERCADOPAGO_ACCESS_TOKEN: 'TEST-0000000000000000-000000-00000000000000000000000000000000-000000000' }).configured).toBe(false);
    expect(svc({}).configured).toBe(false);
    const real = svc({ MERCADOPAGO_ACCESS_TOKEN: 'TEST-1234567890-120000-abcdef-123' });
    expect(real.configured).toBe(true);
    expect(real.sandbox).toBe(true);
  });
  it('valida la firma x-signature de las notificaciones', () => {
    const secret = 'secreto';
    const ts = '1700000000';
    const manifest = `id:123456;request-id:req-1;ts:${ts};`;
    const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
    const mp = svc({ MERCADOPAGO_WEBHOOK_SECRET: secret });
    expect(mp.verifySignature({ 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'req-1' }, '123456')).toBe(true);
    expect(mp.verifySignature({ 'x-signature': `ts=${ts},v1=${'0'.repeat(64)}`, 'x-request-id': 'req-1' }, '123456')).toBe(false);
    expect(mp.verifySignature({}, '123456')).toBe(false);
  });
});
