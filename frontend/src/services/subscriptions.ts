import { api } from '@/services/api';

/** Planes pagados por cuenta: tipos y llamadas a la API. */

export type BillingPeriod = 'monthly' | 'quarterly' | 'semiannual' | 'annual';
export const BILLING_PERIODS: BillingPeriod[] = ['monthly', 'quarterly', 'semiannual', 'annual'];
export const PERIOD_MONTHS: Record<BillingPeriod, number> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };
export const PERIOD_LABELS: Record<BillingPeriod, string> = { monthly: 'Mensual', quarterly: 'Trimestral', semiannual: 'Semestral', annual: 'Anual' };
export type PeriodDiscounts = Record<BillingPeriod, number>;

export interface SubscriptionPlan {
  id: string;
  key: string;
  name: string;
  description: string;
  perks: string[];
  priceUsd: number;
  creditsPerMonth: number;
  maxUsers: number;
  extraUserPriceUsd: number;
  isActive: boolean;
  isPopular: boolean;
  sortOrder: number;
}

export interface PriceQuote {
  period: BillingPeriod;
  months: number;
  discountPercent: number;
  monthlyListUsd: number;
  totalUsd: number;
  perMonthUsd: number;
  savingsUsd: number;
}

export interface ExchangeRate {
  copPerUsd: number;
  source: 'trm' | 'open-er-api' | 'last-known';
  asOf: string;
}

export interface TenantSubscription {
  id: string;
  planId: string;
  plan: SubscriptionPlan;
  period: BillingPeriod;
  months: number;
  extraUsers: number;
  status: 'pending' | 'active' | 'expired' | 'replaced' | 'cancelled' | 'failed';
  source: 'admin' | 'mercadopago';
  priceUsd: number;
  amountCop: number | null;
  startsAt: string | null;
  endsAt: string | null;
  /** Próxima entrega de los créditos del mes. */
  nextCreditsAt: string | null;
  exchangeRate: number | null;
  /** El período lo cobró la renovación automática. */
  autoRenewalId?: string | null;
  createdAt: string;
}

export interface AutoRenewal {
  id: string;
  planId: string;
  plan: SubscriptionPlan;
  period: BillingPeriod;
  extraUsers: number;
  priceUsd: number;
  amountCop: number;
  status: 'pending' | 'authorized' | 'paused' | 'cancelled';
  nextChargeAt: string | null;
}

export interface SubscriptionState {
  current: TenantSubscription | null;
  endsAt: string | null;
  lastPending: TenantSubscription | null;
  paymentsEnabled: boolean;
  /** Renovación automática vigente (Suscripciones de Mercado Pago). */
  autoRenewal: AutoRenewal | null;
  /** La renovación automática se puede contratar. */
  autoRenewEnabled: boolean;
}

export interface Catalog {
  discounts: PeriodDiscounts;
  periods: { id: BillingPeriod; label: string; months: number; discountPercent: number }[];
  plans: (Omit<SubscriptionPlan, 'isActive' | 'sortOrder'> & { prices: Record<BillingPeriod, PriceQuote> })[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Mismo cálculo del backend (subscription-pricing.ts): precio mensual menos el descuento del período. */
export function quotePrice(plan: { priceUsd: number; extraUserPriceUsd: number }, period: BillingPeriod, extraUsers: number, discounts: PeriodDiscounts): PriceQuote {
  const months = PERIOD_MONTHS[period];
  const discountPercent = Math.min(90, Math.max(0, Number(discounts[period]) || 0));
  const monthlyListUsd = round2(plan.priceUsd + Math.max(0, extraUsers) * plan.extraUserPriceUsd);
  const totalUsd = round2(monthlyListUsd * months * (1 - discountPercent / 100));
  return { period, months, discountPercent, monthlyListUsd, totalUsd, perMonthUsd: round2(totalUsd / months), savingsUsd: round2(monthlyListUsd * months - totalUsd) };
}

export const formatUsd = (n: number) => `US$${n.toLocaleString('es-CO', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const formatCop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')} COP`;

// ── Superadmin ──
export interface AdminPlansResponse {
  plans: SubscriptionPlan[];
  discounts: PeriodDiscounts;
  rate: ExchangeRate | null;
  payments: { configured: boolean; sandbox: boolean };
}
export const adminListPlans = () => api.get<AdminPlansResponse>('/admin/billing-plans').then((r) => r.data);
export const adminCreatePlan = (body: Partial<SubscriptionPlan>) => api.post<SubscriptionPlan>('/admin/billing-plans', body).then((r) => r.data);
export const adminUpdatePlan = (id: string, body: Partial<SubscriptionPlan>) => api.patch<SubscriptionPlan>(`/admin/billing-plans/${id}`, body).then((r) => r.data);
export const adminSetDiscounts = (body: Partial<PeriodDiscounts>) => api.put<PeriodDiscounts>('/admin/billing-plans/discounts', body).then((r) => r.data);
export const adminAssignPlan = (tenantId: string, body: { planId: string; period: BillingPeriod; extraUsers: number }) =>
  api.post<SubscriptionState>(`/tenants/${tenantId}/subscription`, body).then((r) => r.data);

// ── Cuenta ──
export const getSubscription = (tenantId: string) => api.get<SubscriptionState>(`/tenants/${tenantId}/subscription`).then((r) => r.data);
export const getCatalog = (tenantId: string) => api.get<Catalog>(`/tenants/${tenantId}/subscription/catalog`).then((r) => r.data);
export const getQuote = (tenantId: string, planId: string, period: BillingPeriod, extraUsers: number) =>
  api
    .get<{ price: PriceQuote; rate: ExchangeRate; amountCop: number; maxUsers: number }>(`/tenants/${tenantId}/subscription/quote`, { params: { planId, period, extraUsers } })
    .then((r) => r.data);
export const verifyRenewal = (tenantId: string, preapprovalId: string) =>
  api.post<SubscriptionState & { result: { status: string; charged: number } }>(`/tenants/${tenantId}/subscription/verify-renewal`, { preapprovalId }).then((r) => r.data);
export const cancelAutoRenewal = (tenantId: string) => api.post<SubscriptionState>(`/tenants/${tenantId}/subscription/auto-renewal/cancel`, {}).then((r) => r.data);
export const startCheckout = (tenantId: string, body: { planId: string; period: BillingPeriod; extraUsers: number; autoRenew?: boolean }) =>
  api.post<{ checkoutUrl: string; amountCop: number; totalUsd: number }>(`/tenants/${tenantId}/subscription/checkout`, body).then((r) => r.data);
export interface CreditPurchaseRow {
  id: string;
  name: string;
  credits: number;
  priceUsd: number;
  amountCop: number;
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  createdAt: string;
}
export interface SubscriptionHistory {
  subscriptions: TenantSubscription[];
  purchases: CreditPurchaseRow[];
  members: number;
  maxUsers: number | null;
}
export const getSubscriptionHistory = (tenantId: string) => api.get<SubscriptionHistory>(`/tenants/${tenantId}/subscription/history`).then((r) => r.data);

export interface CreditMovement {
  id: string;
  type: 'grant' | 'purchase' | 'consume' | 'refund' | 'expire' | 'adjustment';
  amount: number;
  balanceAfter: number;
  source: string | null;
  description: string | null;
  createdAt: string;
}
export const getCreditMovements = (tenantId: string, offset = 0, limit = 20) =>
  api.get<{ data: CreditMovement[]; total: number }>(`/tenants/${tenantId}/billing/transactions`, { params: { limit, offset } }).then((r) => r.data);

export const verifyPayment = (tenantId: string, paymentId: string) =>
  api.post<SubscriptionState>(`/tenants/${tenantId}/subscription/verify`, { paymentId }).then((r) => r.data);
