import { api } from '@/services/api';

/** Créditos por concepto, prioridad de gasto y paquetes de créditos. */

export interface CreditType {
  key: string;
  name: string;
  description: string;
  priority: number;
  renewsMonthly: boolean;
  expiresWithPlan: boolean;
  validityDays: number | null;
  isSystem: boolean;
  isActive: boolean;
}

export interface CreditPackage {
  id: string;
  name: string;
  credits: number;
  priceUsd: number;
  creditTypeKey: string;
  isActive: boolean;
  sortOrder: number;
}

export interface BalanceDetail {
  available: number;
  reserved: number;
  byType: { key: string; name: string; priority: number; renewsMonthly: boolean; expiresWithPlan: boolean; amount: number; nextExpiry: string | null }[];
}

export interface CreditsOverview {
  balance: BalanceDetail;
  packages: CreditPackage[];
  lastPurchase: { id: string; name: string; status: 'pending' | 'paid' | 'failed' | 'cancelled'; credits: number } | null;
  paymentsEnabled: boolean;
}

// ── Superadmin ──
export const adminCreditConfig = () => api.get<{ types: CreditType[]; packages: CreditPackage[] }>('/admin/credit-config').then((r) => r.data);
export const adminCreateCreditType = (body: Partial<CreditType>) => api.post<CreditType>('/admin/credit-config/types', body).then((r) => r.data);
export const adminUpdateCreditType = (key: string, body: Partial<CreditType>) => api.patch<CreditType>(`/admin/credit-config/types/${key}`, body).then((r) => r.data);
export const adminReorderCreditTypes = (keys: string[]) => api.put<CreditType[]>('/admin/credit-config/types/order', { keys }).then((r) => r.data);
export const adminCreatePackage = (body: Partial<CreditPackage>) => api.post<CreditPackage>('/admin/credit-config/packages', body).then((r) => r.data);
export const adminUpdatePackage = (id: string, body: Partial<CreditPackage>) => api.patch<CreditPackage>(`/admin/credit-config/packages/${id}`, body).then((r) => r.data);
export const adminGrantCredits = (tenantId: string, body: { typeKey: string; amount: number; expiresInDays: number | null; description?: string }) =>
  api.post<BalanceDetail>(`/tenants/${tenantId}/credits/grant`, body).then((r) => r.data);

// ── Cuenta ──
export const getCredits = (tenantId: string) => api.get<CreditsOverview>(`/tenants/${tenantId}/credits`).then((r) => r.data);
export const buyCreditPackage = (tenantId: string, packageId: string) =>
  api.post<{ checkoutUrl: string; amountCop: number }>(`/tenants/${tenantId}/credits/checkout`, { packageId }).then((r) => r.data);
export const verifyCreditPayment = (tenantId: string, paymentId: string) =>
  api.post<CreditsOverview & { result: { status: string } }>(`/tenants/${tenantId}/credits/verify`, { paymentId }).then((r) => r.data);

export const formatCredits = (n: number) => Math.round(n).toLocaleString('es-CO');

// ── Consumo y movimientos ──
export type MovementKind = 'all' | 'consumo' | 'entrada' | 'vencimiento';
export interface CreditMovementRow {
  id: string;
  type: 'grant' | 'purchase' | 'consume' | 'refund' | 'expire' | 'adjustment';
  amount: number;
  balanceAfter: number;
  source: string | null;
  sourceLabel: string;
  description: string | null;
  referenceId: string | null;
  createdAt: string;
}
export interface CreditUsage {
  from: string;
  to: string;
  consumed: number;
  operations: number;
  received: number;
  expired: number;
  bySource: { source: string; label: string; credits: number; count: number }[];
  /** Días con consumo (YYYY-MM-DD, hora de Colombia). */
  byDay: { day: string; credits: number }[];
}
export const getCreditUsage = (tenantId: string, from: Date, to: Date) =>
  api.get<CreditUsage>(`/tenants/${tenantId}/credits/usage`, { params: { from: from.toISOString(), to: to.toISOString() } }).then((r) => r.data);
export const listCreditMovements = (
  tenantId: string,
  q: { kind: MovementKind; source: string | null; from: Date; to: Date; offset: number; limit?: number },
) =>
  api
    .get<{ data: CreditMovementRow[]; total: number }>(`/tenants/${tenantId}/credits/movements`, {
      params: { kind: q.kind, source: q.source || undefined, from: q.from.toISOString(), to: q.to.toISOString(), offset: q.offset, limit: q.limit ?? 25 },
    })
    .then((r) => r.data);
