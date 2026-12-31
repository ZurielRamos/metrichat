import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Sparkles } from 'lucide-react';
import { fmtTrialDate, useTrialStatus } from './useTrialStatus';

// Fondo sólido de color accent (se ve igual en modo claro y oscuro); el anillo blanco marca los días.
const COLORS = {
  normal: { bg: 'bg-accent-500 hover:bg-accent-600 shadow-accent-500/40', pulse: false },
  warn: { bg: 'bg-accent-600 hover:bg-accent-700 shadow-accent-600/50', pulse: true },
  expired: { bg: 'bg-red-600 hover:bg-red-700 shadow-red-600/40', pulse: true },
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
        className={`relative flex h-10 w-10 items-center justify-center rounded-full text-white shadow-lg transition-colors ${c.bg}`}
      >
        {c.pulse && <span className={`absolute inset-0 animate-ping rounded-full opacity-40 ${level === 'expired' ? 'bg-red-500' : 'bg-accent-500'}`} aria-hidden="true" />}
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r={R} fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2.5" />
          <circle
            cx="18"
            cy="18"
            r={R}
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - fraction)}
            className="transition-[stroke-dashoffset] duration-700"
          />
        </svg>
        {expired ? (
          <AlertTriangle className="relative h-4 w-4" />
        ) : waiting ? (
          <Sparkles className="relative h-4 w-4" />
        ) : (
          <span className="relative text-[11px] font-extrabold leading-none">{status.daysLeft}d</span>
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
            className="absolute bottom-0 left-full z-50 ml-3 w-72 rounded-2xl border border-border bg-card p-4 text-sm text-foreground shadow-2xl"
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
              className="mt-3 block rounded-lg bg-accent-500 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-accent-600"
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
