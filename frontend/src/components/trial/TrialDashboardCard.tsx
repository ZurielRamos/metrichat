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
  const tone =
    level === 'expired' ? 'border-red-300/40 bg-red-500/15' : level === 'warn' ? 'border-amber-300/40 bg-amber-500/15' : 'border-white/15 bg-white/10';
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
    <div role="status" className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 backdrop-blur ${tone}`}>
      <Icon className="h-5 w-5 shrink-0 text-white" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{title}</p>
        <p className="truncate text-xs text-white/70">{detail}</p>
      </div>
      <Link to={planUrl} className="ml-2 shrink-0 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-50">
        Ver planes
      </Link>
    </div>
  );
}
