import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, Sparkles } from 'lucide-react';
import { fmtTrialDate, useTrialStatus } from './useTrialStatus';

/** Tarjeta de la prueba en la cabecera del Dashboard: días, créditos y la invitación a elegir un plan. */
export function TrialDashboardCard() {
  const view = useTrialStatus();
  if (!view) return null;
  const { status, level, planUrl } = view;
  const waiting = status.clock === 'waiting_channel';
  const Icon = level === 'expired' ? AlertTriangle : waiting ? Sparkles : Clock;
  // Color accent para que destaque sobre la cabecera morada; rojo cuando la prueba terminó.
  const tone =
    level === 'expired'
      ? 'border-red-300/50 bg-gradient-to-r from-red-600 to-red-500 shadow-red-600/40'
      : level === 'warn'
        ? 'border-white/40 bg-gradient-to-r from-accent-600 to-accent-500 shadow-accent-600/50 ring-2 ring-white/30'
        : 'border-accent-300/50 bg-gradient-to-r from-accent-500 to-accent-400 shadow-accent-500/40';
  const button = level === 'expired' ? 'text-red-700 hover:bg-red-50' : 'text-accent-700 hover:bg-accent-50';
  const title = !status.isTrial
    ? 'Tu plan terminó'
    : level === 'expired'
      ? 'Tu prueba gratis terminó'
      : waiting
        ? 'Prueba gratis'
        : `Te ${status.daysLeft === 1 ? 'queda 1 día' : `quedan ${status.daysLeft} días`} de prueba`;
  const detail =
    level === 'expired'
      ? 'Tu cuenta está en solo lectura'
      : waiting
        ? 'Tus días empiezan al conectar tu primer canal'
        : `Termina el ${fmtTrialDate(status.endsAt)} · ${Math.round(status.creditsAvailable).toLocaleString('es-CO')} créditos`;

  return (
    <div role="status" className={`flex items-center gap-3 rounded-xl border px-4 py-3 shadow-lg ${tone}`}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/20">
        <Icon className={`h-5 w-5 text-white ${level !== 'normal' ? 'animate-pulse' : ''}`} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{title}</p>
        <p className="truncate text-xs text-white/85">{detail}</p>
      </div>
      <Link to={planUrl} className={`ml-2 shrink-0 rounded-lg bg-white px-3 py-1.5 text-xs font-bold shadow-sm ${button}`}>
        Ver planes
      </Link>
    </div>
  );
}
