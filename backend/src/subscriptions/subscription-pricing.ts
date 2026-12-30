/** Períodos de pago y cálculo de precios (sin dependencias, para probarlo aislado). */

export const BILLING_PERIODS = ['monthly', 'quarterly', 'semiannual', 'annual'] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

export const PERIOD_MONTHS: Record<BillingPeriod, number> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };

export const PERIOD_LABELS: Record<BillingPeriod, string> = {
  monthly: 'Mensual',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
};

/** Descuento (%) de cada período frente a pagar mes a mes. */
export type PeriodDiscounts = Record<BillingPeriod, number>;

export const DEFAULT_PERIOD_DISCOUNTS: PeriodDiscounts = { monthly: 0, quarterly: 10, semiannual: 20, annual: 33 };

export const MAX_EXTRA_USERS = 100;

export function isBillingPeriod(v: unknown): v is BillingPeriod {
  return typeof v === 'string' && (BILLING_PERIODS as readonly string[]).includes(v);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface PriceQuote {
  period: BillingPeriod;
  months: number;
  discountPercent: number;
  /** Precio mensual sin descuento (plan + usuarios adicionales). */
  monthlyListUsd: number;
  /** Total a pagar por el período. */
  totalUsd: number;
  /** Equivalente mensual del total. */
  perMonthUsd: number;
  /** Ahorro frente a pagar mes a mes. */
  savingsUsd: number;
}

export function quotePrice(
  plan: { priceUsd: number; extraUserPriceUsd: number },
  period: BillingPeriod,
  extraUsers: number,
  discounts: PeriodDiscounts,
): PriceQuote {
  const months = PERIOD_MONTHS[period];
  const discountPercent = Math.min(90, Math.max(0, Number(discounts[period]) || 0));
  const monthlyListUsd = round2(plan.priceUsd + Math.max(0, extraUsers) * plan.extraUserPriceUsd);
  const totalUsd = round2(monthlyListUsd * months * (1 - discountPercent / 100));
  return {
    period,
    months,
    discountPercent,
    monthlyListUsd,
    totalUsd,
    perMonthUsd: round2(totalUsd / months),
    savingsUsd: round2(monthlyListUsd * months - totalUsd),
  };
}

/** Pesos a cobrar: se redondea hacia arriba al peso. */
export function toCop(usd: number, rate: number): number {
  return Math.ceil(usd * rate);
}

/** Suma meses de calendario (31 ene + 1 mes = 28/29 feb). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}
