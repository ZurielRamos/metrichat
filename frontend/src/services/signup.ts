import axios from 'axios';
import type { SessionResponse } from '@/context/AuthContext';

/**
 * Registro autoservicio. Usa axios directo (como el login) y no la instancia con interceptores:
 * esas pantallas muestran sus propios errores y no deben recibir un toast ni una redirección a /login.
 */
const API_BASE = import.meta.env.VITE_API_URL || '/api';

/** WhatsApp de ventas al que llevan los avisos de la prueba. Configurable por entorno. */
export const SALES_WHATSAPP = String(import.meta.env.VITE_SALES_WHATSAPP || '573203191584').replace(/\D/g, '');
export const salesWhatsappUrl = (message: string) =>
  `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(message)}`;

export interface CodeSent {
  status: 'sent';
  expiresInMinutes: number;
  resendInSeconds: number;
}

/** Mensaje de error legible: el que manda el servidor o uno genérico. */
export function errorMessage(err: unknown, fallback = 'No pudimos completar la solicitud. Intenta de nuevo.'): string {
  const e = err as { response?: { status?: number; data?: { message?: string | string[] } }; code?: string };
  if (e?.response?.status === 429) return 'Hiciste muchos intentos. Espera un momento y vuelve a probar.';
  const message = e?.response?.data?.message;
  if (Array.isArray(message)) return message[0] ?? fallback;
  if (typeof message === 'string' && message.trim()) return message;
  if (e?.code === 'ERR_NETWORK') return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  return fallback;
}

export async function startSignup(input: { name: string; email: string; password: string; hp?: string }): Promise<CodeSent> {
  const { data } = await axios.post(`${API_BASE}/signup/start`, input);
  return data;
}

export async function resendSignupCode(email: string): Promise<CodeSent> {
  const { data } = await axios.post(`${API_BASE}/signup/resend`, { email });
  return data;
}

export async function verifySignup(email: string, code: string): Promise<SessionResponse> {
  const { data } = await axios.post(`${API_BASE}/signup/verify`, { email, code });
  return data;
}

export async function signupWithGoogle(credential: string): Promise<SessionResponse> {
  const { data } = await axios.post(`${API_BASE}/signup/google`, { credential });
  return data;
}

export interface OnboardingInput {
  companyName: string;
  website?: string;
  teamSize: string;
  role: string;
  phoneCountry: string;
  phone: string;
  source?: Record<string, string> | null;
}

export async function completeOnboarding(input: OnboardingInput, token: string): Promise<SessionResponse> {
  const { data } = await axios.post(`${API_BASE}/signup/onboarding`, input, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data;
}

export interface TrialStatus {
  isTrial: boolean;
  planStatus: 'trial' | 'expired' | 'active';
  clock: 'waiting_channel' | 'running' | 'ended' | null;
  startedAt: string | null;
  activatedAt: string | null;
  endsAt: string | null;
  daysLeft: number;
  creditsAvailable: number;
  creditsGranted: number;
  limits: { maxAgents: number; maxCampaignRecipients: number; blockedChannels: string[] };
}

export async function fetchTrialStatus(tenantId: string, token: string): Promise<TrialStatus> {
  const { data } = await axios.get(`${API_BASE}/tenants/${tenantId}/trial`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data;
}

// ── Origen de la visita (utm_*, ref) ─────────────────────────────────────
const SOURCE_KEY = 'signupSource';
const SOURCE_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'gclid', 'fbclid'];

/** Guarda de dónde llegó la persona; solo el primer origen, para no pisarlo al navegar entre pasos. */
export function captureSignupSource(search: string): void {
  try {
    if (sessionStorage.getItem(SOURCE_KEY)) return;
    const params = new URLSearchParams(search);
    const source: Record<string, string> = {};
    for (const key of SOURCE_PARAMS) {
      const value = params.get(key);
      if (value) source[key] = value.slice(0, 100);
    }
    if (document.referrer) {
      try {
        const host = new URL(document.referrer).hostname;
        if (host && host !== window.location.hostname) source.referrer = host;
      } catch {
        /* referrer inválido */
      }
    }
    if (Object.keys(source).length) sessionStorage.setItem(SOURCE_KEY, JSON.stringify(source));
  } catch {
    /* sin sessionStorage: no se guarda el origen */
  }
}

export function readSignupSource(): Record<string, string> | null {
  try {
    const raw = sessionStorage.getItem(SOURCE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null;
  }
}
