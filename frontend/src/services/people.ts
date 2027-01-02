import { api } from "./api";
import type { PlatformRole } from "@/lib/platform";

/** Persona del directorio: un usuario de cuentas (no el equipo de la plataforma). */
export interface PersonRow {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  needsPasswordSetup: boolean;
  avatarPath: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  memberships: { tenantId: string; tenantName: string; slug: string; role: string; status: string }[];
}

export interface PeoplePage {
  data: PersonRow[];
  total: number;
  page: number;
  limit: number;
}

export interface PeopleStats {
  total: number;
  active: number;
  inactive: number;
  newLast30d: number;
  activeLast30d: number;
  pending: number;
}

export interface PersonDetail {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  needsPasswordSetup: boolean;
  avatarPath: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  memberships: {
    tenantId: string;
    tenantName: string;
    slug: string;
    role: string;
    status: string;
    since: string;
    planStatus: string | null;
    tenantActive: boolean;
  }[];
  history: { id: string; action: string; actorEmail: string; byOther: boolean; metadata: Record<string, any> | null; createdAt: string }[];
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  platformRole: PlatformRole;
  twoFactorEnabled: boolean;
  needsPasswordSetup: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export type PeopleFilters = {
  search?: string;
  status?: "all" | "active" | "inactive" | "pending";
  tenantId?: string;
  sort?: "recent" | "name" | "lastLogin";
  page?: number;
  limit?: number;
};

const clean = (f: PeopleFilters) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "" && v !== undefined && v !== "all"));

export const people = {
  list: (f: PeopleFilters) => api.get<PeoplePage>("/admin/people", { params: clean(f) }).then((r) => r.data),
  stats: () => api.get<PeopleStats>("/admin/people/stats").then((r) => r.data),
  detail: (id: string) => api.get<PersonDetail>(`/admin/people/${id}`).then((r) => r.data),
  sendPasswordReset: (id: string, reason: string) => api.post(`/admin/people/${id}/password-reset`, { reason }).then((r) => r.data),
  resendAccess: (id: string, tenantId: string, reason: string) => api.post(`/admin/people/${id}/resend-access`, { tenantId, reason }).then((r) => r.data),
  setActive: (id: string, isActive: boolean, reason: string) => api.put(`/admin/people/${id}/status`, { isActive, reason }).then((r) => r.data),
};

export const team = {
  list: () => api.get<TeamMember[]>("/admin/team").then((r) => r.data),
  invite: (body: { name: string; email: string; platformRole: PlatformRole }) =>
    api.post<{ id: string; emailSent: boolean }>("/admin/team", body).then((r) => r.data),
  resendSetup: (id: string) => api.post<{ emailSent: boolean }>(`/admin/team/${id}/resend-setup`).then((r) => r.data),
  setRole: (id: string, platformRole: PlatformRole | null) => api.put(`/admin/platform-roles/${id}`, { platformRole }).then((r) => r.data),
  setActive: (id: string, isActive: boolean) => api.put(`/users/${id}`, { isActive }).then((r) => r.data),
  update: (id: string, body: { name: string; email: string }) => api.put(`/users/${id}`, body).then((r) => r.data),
  resetTwoFactor: (id: string) => api.post(`/admin/platform-roles/${id}/reset-2fa`).then((r) => r.data),
};

export const apiErrorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export const fmtDate = (iso: string | null | undefined, withTime = false) =>
  iso
    ? new Date(iso).toLocaleString("es-CO", withTime ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric" })
    : "—";

/** «hace 3 días» para fechas recientes; la fecha para las viejas. */
export function relative(iso: string | null | undefined): string {
  if (!iso) return "Nunca";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "Ahora";
  if (min < 60) return `Hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `Hace ${d} ${d === 1 ? "día" : "días"}`;
  return fmtDate(iso);
}
