import { api } from "./api";

export type FinanceKind = "income" | "expense";
export type EntryStatus = "pending" | "posted" | "cancelled";

export interface FinanceCategory {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  kind: FinanceKind;
  isSystem: boolean;
  isActive: boolean;
  accountCode: string | null;
}

export interface FinanceVendor {
  id: string;
  name: string;
  kind: "supplier" | "customer" | "payment_provider" | "tax_authority";
  country: string | null;
  taxIdType: string | null;
  taxId: string | null;
  email: string | null;
  notes: string | null;
  isActive: boolean;
}

export interface FinanceEntry {
  id: string;
  entryNumber: string;
  kind: FinanceKind;
  categoryId: string;
  vendorId: string | null;
  tenantId: string | null;
  status: EntryStatus;
  accrualDate: string;
  paidDate: string | null;
  currency: string;
  amountMinor: number;
  taxAmountMinor: number | null;
  withholdingMinor: number | null;
  feeAmountMinor: number | null;
  fxRate: number;
  fxSource: string;
  amountBaseMinor: number;
  source: "manual" | "payment_provider" | "recurring" | "system";
  externalRef: string | null;
  documentType: string | null;
  documentNumber: string | null;
  documentName: string | null;
  reversesEntryId: string | null;
  reversedByEntryId: string | null;
  description: string | null;
  createdAt: string;
}

export interface RecurringRule {
  id: string;
  name: string;
  kind: FinanceKind;
  categoryId: string;
  vendorId: string | null;
  currency: string;
  amountMinor: number;
  frequency: "monthly" | "quarterly" | "yearly";
  nextRunDate: string;
  endDate: string | null;
  autoPost: boolean;
  isActive: boolean;
}

export interface PeriodClose {
  id: string;
  period: string;
  closedAt: string;
  note: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
}

export interface Summary {
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  marginPct: number | null;
  entries: number;
  months: { period: string; incomeMinor: number; expenseMinor: number; netMinor: number }[];
  pending: { receivableMinor: number; payableMinor: number; entries: number };
}

export interface PaymentProviderStatus {
  key: "mercadopago" | "merchant_of_record" | "stripe" | "paypal";
  label: string;
  available: boolean;
  enabled: boolean;
  currencies: string[];
  role: "domestic" | "international" | null;
}

export interface ReconcileStatus {
  missing: number;
  mismatches: { entryId: string; entryNumber: string; paymentId: string; sale: { kind: string; id: string }; recordedMinor: number; expectedMinor: number }[];
  providers: PaymentProviderStatus[];
}

export interface ReconcileResult {
  checked: number;
  recorded: number;
  failed: { paymentId: string; error: string }[];
  remaining: number | null;
  busy: boolean;
}

export interface PnlLine {
  categoryId: string;
  name: string;
  code: string;
  group: string | null;
  accountCode: string | null;
  kind: FinanceKind;
  byMonth: Record<string, number>;
  totalMinor: number;
  previousMinor: number;
  variationPct: number | null;
}

export interface Pnl {
  from: string;
  to: string;
  previous: { from: string; to: string };
  months: string[];
  lines: PnlLine[];
  monthTotals: { period: string; incomeMinor: number; expenseMinor: number; netMinor: number }[];
  totals: {
    incomeMinor: number;
    expenseMinor: number;
    netMinor: number;
    previousIncomeMinor: number;
    previousExpenseMinor: number;
    previousNetMinor: number;
    incomeVariationPct: number | null;
    expenseVariationPct: number | null;
    netVariationPct: number | null;
  };
}

export interface AccountingSettings {
  voucherType: string;
  costCenter: string;
  counterpartDefault: string;
  counterpartByProvider: Record<string, string>;
  vatGenerated: string;
  vatDeductible: string;
  withholdingPayable: string;
  withholdingReceivable: string;
}

export interface AccountingPreview {
  from: string;
  to: string;
  entries: number;
  lines: number;
  totalDebitMinor: number;
  totalCreditMinor: number;
  balanced: boolean;
  issues: { level: "error" | "warning"; message: string; count: number }[];
  canExport: boolean;
  allClosed: boolean;
  lastExport: { id: string; createdAt: string; changedSince: boolean } | null;
}

export interface AccountingExport {
  id: string;
  fromDate: string;
  toDate: string;
  entriesCount: number;
  linesCount: number;
  totalDebitMinor: number;
  allClosed: boolean;
  createdAt: string;
}

export interface UnitEconomicsTenant {
  tenantId: string;
  name: string;
  plan: string;
  revenueMinor: number;
  attributedCostsMinor: number;
  aiCostUsd: number;
  aiCostMinor: number | null;
  aiCalls: number;
  creditsConsumed: number;
  aiCreditsConsumed: number;
  grossMarginMinor: number | null;
  marginPct: number | null;
}

export interface UnitEconomics {
  from: string;
  to: string;
  fx: { fallbackRate: number | null };
  totals: {
    revenueMinor: number;
    attributedCostsMinor: number;
    aiCostUsd: number;
    aiCostMinor: number | null;
    grossMarginMinor: number | null;
    marginPct: number | null;
    aiCalls: number;
    unpricedCalls: number;
    estimatedCalls: number;
    platformAiCostUsd: number;
    creditsConsumed: number;
    aiCreditsConsumed: number;
    aiCostPer1000CreditsUsd: number | null;
    salePricePer1000CreditsUsd: { min: number | null; max: number | null };
    paidToAiProvidersMinor: number;
  };
  byTenant: UnitEconomicsTenant[];
  byPlan: {
    plan: string;
    tenants: number;
    revenueMinor: number;
    attributedCostsMinor: number;
    aiCostUsd: number;
    aiCostMinor: number | null;
    creditsConsumed: number;
    grossMarginMinor: number | null;
    marginPct: number | null;
    aiCostPerTenantUsd: number;
    pricePer1000CreditsUsd: number | null;
  }[];
  bySource: { source: string; calls: number; costUsd: number }[];
  byModel: { model: string; calls: number; costUsd: number; tokensIn: number; tokensOut: number }[];
}

export function formatUsd(value: number, digits = 2) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 2) }).format(value);
}

export interface EntryFilters {
  from?: string;
  to?: string;
  kind?: string;
  status?: string;
  categoryId?: string;
  vendorId?: string;
  source?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

const clean = (f: object) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "" && v != null));
const base = "/admin/finance";

export const ENTRY_STATUS_LABELS: Record<EntryStatus, string> = { pending: "Pendiente", posted: "Confirmado", cancelled: "Cancelado" };
export const SOURCE_LABELS: Record<FinanceEntry["source"], string> = { manual: "Manual", payment_provider: "Pasarela", recurring: "Recurrente", system: "Sistema" };
export const VENDOR_KIND_LABELS: Record<FinanceVendor["kind"], string> = { supplier: "Proveedor", customer: "Cliente", payment_provider: "Pasarela de pago", tax_authority: "Autoridad tributaria" };
export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  invoice: "Factura",
  support_document: "Documento soporte",
  receipt: "Recibo",
  payroll: "Nómina",
  tax_form: "Formulario de impuestos",
  other: "Otro",
};
export const FREQUENCY_LABELS: Record<RecurringRule["frequency"], string> = { monthly: "Mensual", quarterly: "Trimestral", yearly: "Anual" };
export const CURRENCIES = ["COP", "USD", "EUR", "MXN", "BRL", "ARS", "CLP", "PEN"];

const ZERO_DECIMALS = new Set(["JPY", "CLP", "KRW", "PYG"]);
export const toMajor = (minor: number, currency: string) => minor / (ZERO_DECIMALS.has(currency) ? 1 : 100);

export function formatMoney(minor: number, currency = "COP") {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "COP" || ZERO_DECIMALS.has(currency) ? 0 : 2,
  }).format(toMajor(minor, currency));
}

export function apiError(err: unknown, fallback: string): string {
  const m = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  return Array.isArray(m) ? m.join(". ") : m || fallback;
}

export const finance = {
  entries: (f: EntryFilters) => api.get<{ data: FinanceEntry[]; total: number }>(`${base}/entries`, { params: clean(f) }).then((r) => r.data),
  createEntry: (body: Record<string, unknown>) => api.post<FinanceEntry>(`${base}/entries`, body).then((r) => r.data),
  postEntry: (id: string, paidDate: string) => api.post<FinanceEntry>(`${base}/entries/${id}/post`, { paidDate }).then((r) => r.data),
  cancelEntry: (id: string, reason: string) => api.post<FinanceEntry>(`${base}/entries/${id}/cancel`, { reason }).then((r) => r.data),
  reverseEntry: (id: string, reason: string, date: string) => api.post<FinanceEntry>(`${base}/entries/${id}/reverse`, { reason, date }).then((r) => r.data),
  attach: (id: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return api.post<FinanceEntry>(`${base}/entries/${id}/document`, fd).then((r) => r.data);
  },
  async download(url: string, params: object, filename: string) {
    const { data } = await api.get<Blob>(url, { params: clean(params), responseType: "blob" });
    const href = URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(href);
  },
  document: (e: FinanceEntry) => finance.download(`${base}/entries/${e.id}/document`, {}, e.documentName ?? "comprobante"),
  exportCsv: (f: EntryFilters) => finance.download(`${base}/entries/export.csv`, { ...f, limit: undefined, offset: undefined }, `movimientos-${f.from ?? "inicio"}-${f.to ?? "hoy"}.csv`),

  categories: () => api.get<FinanceCategory[]>(`${base}/categories`).then((r) => r.data),
  createCategory: (body: Record<string, unknown>) => api.post<FinanceCategory>(`${base}/categories`, body).then((r) => r.data),
  updateCategory: (id: string, body: Record<string, unknown>) => api.patch<FinanceCategory>(`${base}/categories/${id}`, body).then((r) => r.data),
  vendors: () => api.get<FinanceVendor[]>(`${base}/vendors`).then((r) => r.data),
  createVendor: (body: Record<string, unknown>) => api.post<FinanceVendor>(`${base}/vendors`, body).then((r) => r.data),
  updateVendor: (id: string, body: Record<string, unknown>) => api.patch<FinanceVendor>(`${base}/vendors/${id}`, body).then((r) => r.data),

  recurring: () => api.get<RecurringRule[]>(`${base}/recurring`).then((r) => r.data),
  createRecurring: (body: Record<string, unknown>) => api.post<RecurringRule>(`${base}/recurring`, body).then((r) => r.data),
  updateRecurring: (id: string, body: Record<string, unknown>) => api.patch<RecurringRule>(`${base}/recurring/${id}`, body).then((r) => r.data),
  runRecurring: () => api.post<{ generated: number }>(`${base}/recurring/run`).then((r) => r.data),

  periods: () => api.get<PeriodClose[]>(`${base}/periods`).then((r) => r.data),
  closePeriod: (period: string, note: string) => api.post<PeriodClose>(`${base}/periods/${period}/close`, { note }).then((r) => r.data),
  reopenPeriod: (period: string, reason: string) => api.post<PeriodClose>(`${base}/periods/${period}/reopen`, { reason }).then((r) => r.data),

  reconcileStatus: () => api.get<ReconcileStatus>(`${base}/reconcile`).then((r) => r.data),
  reconcile: (limit = 200) => api.post<ReconcileResult>(`${base}/reconcile`, { limit }).then((r) => r.data),

  pnl: (from: string, to: string) => api.get<Pnl>(`${base}/reports/pnl`, { params: { from, to } }).then((r) => r.data),
  accountingSettings: () => api.get<AccountingSettings>(`${base}/accounting/settings`).then((r) => r.data),
  saveAccountingSettings: (body: AccountingSettings) => api.patch<AccountingSettings>(`${base}/accounting/settings`, body).then((r) => r.data),
  accountingPreview: (from: string, to: string) => api.get<AccountingPreview>(`${base}/accounting/preview`, { params: { from, to } }).then((r) => r.data),
  accountingExports: () => api.get<AccountingExport[]>(`${base}/accounting/exports`).then((r) => r.data),
  async accountingExport(from: string, to: string) {
    const res = await api.post<Blob>(`${base}/accounting/export`, { from, to }, { responseType: "blob" });
    const name = /filename="([^"]+)"/.exec(String(res.headers["content-disposition"] ?? ""))?.[1] ?? `contabilidad-${from}-a-${to}.xlsx`;
    const href = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
    URL.revokeObjectURL(href);
  },
  unitEconomics: (from: string, to: string) => api.get<UnitEconomics>(`${base}/reports/unit-economics`, { params: { from, to } }).then((r) => r.data),

  summary: (from: string, to: string) => api.get<Summary>(`${base}/reports/summary`, { params: { from, to } }).then((r) => r.data),
  byCategory: (from: string, to: string) =>
    api.get<{ categoryId: string; name: string; parent: string | null; kind: FinanceKind; totalMinor: number; entries: number }[]>(`${base}/reports/by-category`, { params: { from, to } }).then((r) => r.data),
  byVendor: (from: string, to: string) =>
    api.get<{ vendorId: string | null; name: string; totalMinor: number; entries: number }[]>(`${base}/reports/by-vendor`, { params: { from, to } }).then((r) => r.data),
  byTenant: (from: string, to: string) =>
    api.get<{ tenantId: string; name: string; incomeMinor: number; expenseMinor: number; netMinor: number }[]>(`${base}/reports/by-tenant`, { params: { from, to } }).then((r) => r.data),
};

/** Hoy en Colombia (AAAA-MM-DD). */
export function todayBogota(): string {
  return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
}

export function monthRange(offsetMonths = 0): { from: string; to: string } {
  const [y, m] = todayBogota().split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1 + offsetMonths, 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}
