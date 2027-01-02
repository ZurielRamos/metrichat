import { api } from "./api";

export type AccountStatusFilter = "all" | "active" | "inactive" | "trial" | "expired" | "paid" | "dev";
export type AccountSort = "recent" | "name" | "activity" | "credits" | "seats";

/** Fila del listado de cuentas (todo calculado en el servidor). */
export interface AccountRow {
  id: string;
  name: string;
  slug: string;
  iconPath: string | null;
  isActive: boolean;
  isDev: boolean;
  planStatus: "active" | "trial" | "expired";
  trialEndsAt: string | null;
  maxAgents: number;
  seatsUsed: number;
  credits: number;
  owner: { id: string; name: string; email: string } | null;
  plan: { name: string; endsAt: string | null } | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountsPage {
  data: AccountRow[];
  total: number;
  page: number;
  limit: number;
}

export interface AccountsStats {
  total: number;
  active: number;
  inactive: number;
  trial: number;
  expired: number;
  paid: number;
  newLast30d: number;
}

export interface AccountMember {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  needsPasswordSetup: boolean;
  lastLoginAt: string | null;
  role: string;
  status: string;
  since: string;
  countsSeat: boolean;
  isPlatform: boolean;
}

export interface AccountOverview extends AccountRow {
  usage: {
    contacts: number;
    contactsLast30d: number;
    openConversations: number;
    messagesLast30d: number;
    outboundLast30d: number;
    campaigns: number;
    activeCampaigns: number;
    automations: number;
    activeAutomations: number;
    teams: number;
  };
  channels: { channel: string; total: number; connected: number }[];
  members: AccountMember[];
}

export interface CreditMovement {
  id: string;
  type: "grant" | "purchase" | "consume" | "refund" | "expire" | "adjustment";
  amount: number;
  balanceAfter: number;
  source: string | null;
  description: string | null;
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  actorLabel: string | null;
  actorRole?: string | null;
  targetType: string;
  metadata: Record<string, any> | null;
  createdAt: string;
}

export interface Paged<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export type AccountsFilters = { search?: string; status?: AccountStatusFilter; sort?: AccountSort; page?: number; limit?: number };

const clean = (f: Record<string, unknown>) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "" && v !== undefined && v !== "all"));

export const accounts = {
  list: (f: AccountsFilters) => api.get<AccountsPage>("/admin/accounts", { params: clean(f) }).then((r) => r.data),
  stats: () => api.get<AccountsStats>("/admin/accounts/stats").then((r) => r.data),
  overview: (id: string) => api.get<AccountOverview>(`/admin/accounts/${id}`).then((r) => r.data),
  transactions: (id: string, page: number, limit = 20) =>
    api.get<Paged<CreditMovement>>(`/admin/accounts/${id}/transactions`, { params: { page, limit } }).then((r) => r.data),
  activity: (id: string, source: "panel" | "support", page: number, limit = 20) =>
    api.get<Paged<ActivityEntry>>(`/admin/accounts/${id}/activity`, { params: { source, page, limit } }).then((r) => r.data),
  update: (id: string, body: { name?: string; maxAgents?: number; isDev?: boolean }) => api.patch<AccountOverview>(`/admin/accounts/${id}`, body).then((r) => r.data),
  /** El icono se sube por la ruta de cuentas existente (multipart). */
  uploadIcon: (id: string, file: File) => {
    const fd = new FormData();
    fd.append("icon", file);
    return api.put(`/tenants/${id}`, fd, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data);
  },
  setActive: (id: string, isActive: boolean, reason: string) => api.put<{ isActive: boolean }>(`/admin/accounts/${id}/status`, { isActive, reason }).then((r) => r.data),
  remove: (id: string, confirmName: string, reason: string) => api.delete(`/admin/accounts/${id}`, { data: { confirmName, reason } }).then((r) => r.data),
  supportEntry: (id: string, reason: string) => api.post<{ slug: string }>(`/admin/accounts/${id}/support-entry`, { reason }).then((r) => r.data),
};

export const fileUrl = (path: string | null | undefined) => (!path ? null : path.startsWith("http") ? path : `/${path}`);

export const fmtCredits = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 2 });

/** Etiqueta comercial de la cuenta: prueba, prueba vencida, plan pagado o sin plan. */
export function commercialStatus(a: Pick<AccountRow, "planStatus" | "plan" | "trialEndsAt">): { label: string; tone: "info" | "danger" | "brand" | "neutral"; hint?: string } {
  if (a.planStatus === "trial") return { label: "En prueba", tone: "info", hint: a.trialEndsAt ? `Vence ${new Date(a.trialEndsAt).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}` : undefined };
  if (a.planStatus === "expired") return { label: "Prueba vencida", tone: "danger" };
  if (a.plan) return { label: a.plan.name, tone: "brand", hint: a.plan.endsAt ? `Hasta ${new Date(a.plan.endsAt).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}` : undefined };
  return { label: "Sin plan", tone: "neutral" };
}
