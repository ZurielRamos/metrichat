import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { fmtTrialDate, useTrialStatus } from './useTrialStatus';

const COLORS = {
  normal: { ring: '#8f94d8', text: 'text-white', bg: 'bg-white/10 hover:bg-white/15' },
  warn: { ring: '#f59e0b', text: 'text-amber-300', bg: 'bg-amber-500/15 hover:bg-amber-500/25' },
  expired: { ring: '#ef4444', text: 'text-red-300', bg: 'bg-red-500/15 hover:bg-red-500/25' },
};

/**
 * Indicador de la prueba en la barra lateral: un círculo con los días que quedan y un anillo que
 * se vacía. Al tocarlo muestra el detalle y la invitación a elegir un plan. No ocupa espacio en
 * el contenido.
 */
export function TrialIndicator() {
  const view = useTrialStatus();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!view) return null;
  const { status, level, planUrl, totalDays } = view;
  const c = COLORS[level];
  const running = status.clock === 'running';
  const waiting = status.clock === 'waiting_channel';
  const expired = level === 'expired';
  const R = 15;
  const CIRC = 2 * Math.PI * R;
  const fraction = running ? Math.min(1, Math.max(0, status.daysLeft / totalDays)) : waiting ? 1 : 0;
  const label = !status.isTrial
    ? 'Tu plan terminó'
    : expired
      ? 'Tu prueba terminó'
      : waiting
        ? 'Prueba gratis: tus días empiezan al conectar un canal'
        : `Prueba gratis: ${status.daysLeft === 1 ? 'queda 1 día' : `quedan ${status.daysLeft} días`}`;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-expanded={open}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors ${c.bg}`}
      >
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
          <circle
            cx="18"
            cy="18"
            r={R}
            fill="none"
            stroke={c.ring}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - fraction)}
            className="transition-[stroke-dashoffset] duration-700"
          />
        </svg>
        {expired ? (
          <AlertTriangle className={`relative h-4 w-4 ${c.text}`} />
        ) : waiting ? (
          <Sparkles className={`relative h-4 w-4 ${c.text}`} />
        ) : (
          <span className={`relative text-[11px] font-bold leading-none ${c.text}`}>{status.daysLeft}d</span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Estado de la prueba"
            initial={{ opacity: 0, x: -6, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute bottom-0 left-full z-50 ml-3 w-72 rounded-xl border border-border bg-card p-4 text-sm text-foreground shadow-2xl"
          >
            <p className="font-semibold">{!status.isTrial ? 'Tu plan terminó' : expired ? 'Tu prueba gratis terminó' : 'Prueba gratis'}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {expired
                ? 'Tus datos están a salvo y puedes consultarlos. Elige un plan para volver a enviar mensajes y editar.'
                : waiting
                  ? `Tus días de prueba empiezan a contar cuando conectes tu primer canal. Tienes hasta el ${fmtTrialDate(status.endsAt)} para hacerlo.`
                  : `Te ${status.daysLeft === 1 ? 'queda 1 día' : `quedan ${status.daysLeft} días`}: termina el ${fmtTrialDate(status.endsAt)}.`}
            </p>
            {status.isTrial && !expired && (
              <p className="mt-3 flex items-baseline justify-between rounded-lg bg-muted/60 px-3 py-2 text-xs">
                <span className="text-muted-foreground">Créditos disponibles</span>
                <strong className={view.lowCredits ? 'text-amber-600' : ''}>{Math.round(status.creditsAvailable).toLocaleString('es-CO')}</strong>
              </p>
            )}
            <Link
              to={planUrl}
              onClick={() => setOpen(false)}
              className="mt-3 block rounded-lg bg-brand-600 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-brand-700"
            >
              Elegir un plan
            </Link>
            {waiting && (
              <Link
                to={`/${view.slug}/comunicaciones/canales/nuevo`}
                onClick={() => setOpen(false)}
                className="mt-2 block rounded-lg border border-border px-3 py-2 text-center text-xs font-semibold hover:bg-muted"
              >
                Conectar un canal
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
