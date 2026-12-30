import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Clock, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { fetchTrialStatus, salesWhatsappUrl, type TrialStatus } from '@/services/signup';

const REFRESH_MS = 5 * 60 * 1000;

/**
 * Aviso de la prueba gratis, arriba del contenido de la cuenta. No aparece en cuentas normales.
 * Solo consulta el estado a la API cuando la sesión indica que la cuenta está en prueba o vencida.
 */
export function TrialBanner() {
  const { user, token } = useAuth();
  const slug = useLocation().pathname.split('/')[1];
  const tenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug)?.tenant;
  const inTrial = !!tenant && !user?.isSuperAdmin && !!tenant.planStatus && tenant.planStatus !== 'active';
  const tenantId = tenant?.id;

  const [status, setStatus] = useState<TrialStatus | null>(null);

  useEffect(() => {
    if (!inTrial || !tenantId || !token) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    const load = () => {
      fetchTrialStatus(tenantId, token)
        .then((s) => !cancelled && setStatus(s))
        .catch(() => undefined); // El aviso es informativo: un fallo de red no debe molestar.
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [inTrial, tenantId, token]);

  if (!tenant || !status || !status.isTrial || status.planStatus === 'active') return null;

  const plan = (reason: string) => salesWhatsappUrl(`Hola, mi prueba de Metri.chat (cuenta ${tenant.name}) ${reason}. Quiero elegir un plan.`);
  const base = 'mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-2.5 text-sm shrink-0';
  const cta = 'ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors';

  if (status.planStatus === 'expired') {
    return (
      <div role="status" className={`${base} border-red-500/30 bg-red-500/10 text-foreground`}>
        <AlertTriangle size={16} className="shrink-0 text-red-500" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <strong>Tu prueba gratis terminó.</strong> Tus datos están a salvo y puedes consultarlos. Elige un plan para volver a enviar mensajes y editar.
        </p>
        <a href={plan('terminó')} target="_blank" rel="noopener" className={`${cta} bg-red-600 text-white hover:bg-red-700`}>Elegir un plan</a>
      </div>
    );
  }

  if (status.clock === 'waiting_channel') {
    return (
      <div role="status" className={`${base} border-brand-500/30 bg-brand-500/10 text-foreground`}>
        <Sparkles size={16} className="shrink-0 text-brand-600" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <strong>Prueba gratis.</strong> Tus días empiezan a contar cuando conectes tu primer canal. Tienes {status.creditsAvailable} créditos de regalo para probar.
        </p>
        <Link to={`/${slug}/comunicaciones/canales/nuevo`} className={`${cta} bg-brand-800 text-white hover:bg-brand-700`}>Conectar un canal</Link>
      </div>
    );
  }

  const lowDays = status.daysLeft <= 2;
  const lowCredits = status.creditsGranted > 0 && status.creditsAvailable <= status.creditsGranted * 0.1;
  const warn = lowDays || lowCredits;
  return (
    <div role="status" className={`${base} ${warn ? 'border-amber-500/40 bg-amber-500/10 text-foreground' : 'border-brand-500/30 bg-brand-500/10 text-foreground'}`}>
      <Clock size={16} className={`shrink-0 ${warn ? 'text-amber-600' : 'text-brand-600'}`} aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <strong>Prueba gratis:</strong> te {status.daysLeft === 1 ? 'queda 1 día' : `quedan ${status.daysLeft} días`} y {status.creditsAvailable} créditos.
        {lowCredits && ' Te quedan pocos créditos.'}
      </p>
      <a
        href={plan(lowDays ? 'está por terminar' : 'está en curso')}
        target="_blank"
        rel="noopener"
        className={`${cta} ${warn ? 'bg-amber-600 text-white hover:bg-amber-700' : 'bg-brand-800 text-white hover:bg-brand-700'}`}
      >
        Elegir un plan
      </a>
    </div>
  );
}
