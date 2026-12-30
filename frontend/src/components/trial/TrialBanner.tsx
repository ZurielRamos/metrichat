import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, Clock, X } from 'lucide-react';
import { useTrialStatus } from './useTrialStatus';

const today = () => new Date().toISOString().slice(0, 10);
const dismissKey = (slug: string) => `trialBannerDismissed:${slug}`;

/**
 * Aviso urgente de la prueba, arriba del contenido. Solo aparece cuando hace falta: quedan 2 días
 * o menos, quedan pocos créditos, o la prueba (o el plan) ya terminó. El estado normal se ve en
 * el indicador de la barra lateral y en la tarjeta del Dashboard. Mientras la cuenta sigue activa
 * se puede cerrar por el resto del día.
 */
export function TrialBanner() {
  const view = useTrialStatus();
  const { pathname } = useLocation();
  const [dismissedOn, setDismissedOn] = useState<string | null>(() => {
    try {
      return localStorage.getItem(dismissKey(pathname.split('/')[1] ?? ''));
    } catch {
      return null;
    }
  });

  if (!view || view.level === 'normal') return null;
  // La página de planes ya se muestra: no hace falta el aviso encima.
  if (pathname.endsWith('/plan')) return null;
  const { status, planUrl, slug } = view;
  const expired = view.level === 'expired';
  if (!expired && dismissedOn === today()) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissKey(slug), today());
    } catch {
      /* sin almacenamiento: se cierra solo en esta vista */
    }
    setDismissedOn(today());
  };

  const base = 'mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-2.5 text-sm shrink-0';
  const cta = 'ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors';

  if (expired) {
    return (
      <div role="status" className={`${base} border-red-500/30 bg-red-500/10 text-foreground`}>
        <AlertTriangle size={16} className="shrink-0 text-red-500" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <strong>{status.isTrial ? 'Tu prueba gratis terminó.' : 'Tu plan terminó.'}</strong> Tus datos están a salvo y puedes consultarlos. Elige un plan para volver a enviar mensajes y editar.
        </p>
        <Link to={planUrl} className={`${cta} bg-red-600 text-white hover:bg-red-700`}>Elegir un plan</Link>
      </div>
    );
  }

  const parts = [
    view.lowDays ? (status.daysLeft <= 0 ? 'tu prueba termina hoy' : status.daysLeft === 1 ? 'te queda 1 día de prueba' : `te quedan ${status.daysLeft} días de prueba`) : null,
    view.lowCredits ? `te quedan ${Math.round(status.creditsAvailable).toLocaleString('es-CO')} créditos` : null,
  ].filter(Boolean);
  const sentence = parts.join(' y ');

  return (
    <div role="status" className={`${base} border-amber-500/40 bg-amber-500/10 text-foreground`}>
      <Clock size={16} className="shrink-0 text-amber-600" aria-hidden="true" />
      <p className="min-w-0 flex-1">
        <strong>{sentence.charAt(0).toUpperCase() + sentence.slice(1)}.</strong> Elige un plan para seguir sin interrupciones.
      </p>
      <Link to={planUrl} className={`${cta} bg-amber-600 text-white hover:bg-amber-700`}>Elegir un plan</Link>
      <button type="button" onClick={dismiss} aria-label="Ocultar por hoy" title="Ocultar por hoy" className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X size={16} />
      </button>
    </div>
  );
}
