import axios from 'axios';
import type { SessionResponse } from '@/context/AuthContext';

/**
 * Registro autoservicio. Usa axios directo (como el login) y no la instancia con interceptores:
 * esas pantallas muestran sus propios errores y no deben recibir un toast ni una redirección a /login.
 */
const API_BASE = import.meta.env.VITE_API_URL || '/api';

/**
 * El registro (cuenta y código del correo) vive en el sitio web. Al terminar, el sitio entrega la
 * sesión en /login/continue. Aquí solo queda el asistente de empresa para quien lo dejó a medias.
 */
export const SIGNUP_URL = String(import.meta.env.VITE_SIGNUP_URL || 'https://www.metri.chat/registro');
/** WhatsApp de ventas al que llevan los avisos de la prueba. Configurable por entorno. */
export const SALES_WHATSAPP = String(import.meta.env.VITE_SALES_WHATSAPP || '573203191584').replace(/\D/g, '');
export const salesWhatsappUrl = (message: string) =>
  `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(message)}`;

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
