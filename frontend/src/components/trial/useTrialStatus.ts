import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { fetchTrialStatus, type TrialStatus } from '@/services/signup';

const REFRESH_MS = 5 * 60 * 1000;
const DAY_MS = 86_400_000;

/**
 * Estado de la prueba de la cuenta abierta, compartido por el indicador de la barra lateral, la
 * tarjeta del Dashboard y el aviso urgente: una sola consulta por cuenta cada 5 minutos (o al
 * volver a la pestaña). Solo consulta si la sesión dice que la cuenta está en prueba o vencida.
 */
const cache = new Map<string, { status: TrialStatus | null; at: number; loading?: Promise<void> }>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function load(tenantId: string, token: string, force = false): void {
  const hit = cache.get(tenantId);
  if (hit?.loading || (!force && hit && Date.now() - hit.at < REFRESH_MS)) return;
  const loading = fetchTrialStatus(tenantId, token)
    .then((status) => {
      cache.set(tenantId, { status, at: Date.now() });
    })
    .catch(() => {
      cache.set(tenantId, { status: hit?.status ?? null, at: Date.now() }); // un fallo de red no debe molestar
    })
    .finally(notify);
  cache.set(tenantId, { status: hit?.status ?? null, at: hit?.at ?? 0, loading });
}

export interface TrialView {
  status: TrialStatus;
  slug: string;
  tenantName: string;
  planUrl: string;
  /** Días totales del período de prueba (para el anillo de progreso). */
  totalDays: number;
  /** normal | warn (≤ 2 días o pocos créditos) | expired */
  level: 'normal' | 'warn' | 'expired';
  lowDays: boolean;
  lowCredits: boolean;
}

export function useTrialStatus(): TrialView | null {
  const { user, token } = useAuth();
  const slug = useLocation().pathname.split('/')[1] ?? '';
  const tenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug)?.tenant;
  const watch = !!tenant && !!tenant.planStatus && tenant.planStatus !== 'active';
  const tenantId = tenant?.id;
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  useEffect(() => {
    if (!watch || !tenantId || !token) return;
    load(tenantId, token);
    const timer = setInterval(() => load(tenantId, token, true), REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && load(tenantId, token);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [watch, tenantId, token]);

  const status = watch && tenantId ? cache.get(tenantId)?.status : null;
  if (!status || !tenant || status.planStatus === 'active') return null;
  const lowDays = status.clock === 'running' && status.daysLeft <= 2;
  const lowCredits = status.isTrial && status.creditsGranted > 0 && status.creditsAvailable <= status.creditsGranted * 0.1;
  const span = status.activatedAt && status.endsAt ? Math.round((new Date(status.endsAt).getTime() - new Date(status.activatedAt).getTime()) / DAY_MS) : 0;
  return {
    status,
    slug,
    tenantName: tenant.name,
    planUrl: `/${slug}/plan`,
    totalDays: Math.max(1, span || status.daysLeft || 1),
    level: status.planStatus === 'expired' ? 'expired' : lowDays || lowCredits ? 'warn' : 'normal',
    lowDays,
    lowCredits,
  };
}

export const fmtTrialDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'long' }) : '';
