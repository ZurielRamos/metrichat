import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Check, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { useBranding } from '../../context/BrandingContext';
import logo from '../../assets/logo-metrichat.svg';
import icon from '../../assets/icono-metrichat.svg';
import { STEPS } from './signup.shared';

const BENEFITS = [
  { icon: Sparkles, title: 'Pruébalo gratis', text: 'Tus días de prueba empiezan a contar cuando conectas tu primer canal.' },
  { icon: ShieldCheck, title: 'Sin tarjeta de crédito', text: 'No te pedimos ningún dato de pago para empezar.' },
  { icon: MessageCircle, title: 'Te acompañamos', text: 'Un equipo en español te ayuda por WhatsApp a dejar todo funcionando.' },
];

export function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

/** Mensaje de error de un formulario: se anuncia a los lectores de pantalla y no mueve el diseño. */
export function FormError({ children }: { children?: ReactNode }) {
  return (
    <p role="alert" aria-live="polite" className={`text-xs min-h-4 transition-opacity ${children ? 'text-red-500 opacity-100' : 'opacity-0'}`}>
      {children || '\u00A0'}
    </p>
  );
}

/**
 * Marco de las pantallas del registro: el formulario a la izquierda y, en pantallas grandes,
 * los beneficios a la derecha. `step` (0 a 2) marca el avance.
 */
export function SignupShell({ step, children }: { step: 0 | 1 | 2; children: ReactNode }) {
  const branding = useBranding();
  return (
    <div className="min-h-screen flex bg-white">
      <div className="flex-1 flex flex-col items-center justify-center px-6 sm:px-8 py-10">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-sm"
        >
          <a href="https://metri.chat" aria-label={branding.name}>
            <img src={logo} alt={branding.name} className="h-9 mb-8" />
          </a>

          <ol className="mb-8 flex items-center gap-2" aria-label="Progreso del registro">
            {STEPS.map((label, i) => (
              <li key={label} className="flex flex-1 flex-col gap-1.5" aria-current={i === step ? 'step' : undefined}>
                <span className={`h-1 rounded-full transition-colors ${i <= step ? 'bg-[#454898]' : 'bg-gray-200'}`} />
                <span className={`text-[11px] font-medium ${i === step ? 'text-[#454898]' : 'text-gray-400'}`}>{label}</span>
              </li>
            ))}
          </ol>

          {children}

          <p className="mt-10 text-center text-xs text-gray-400">© {new Date().getFullYear()} {branding.name}</p>
        </motion.div>
      </div>

      <div className="hidden lg:flex flex-1 items-center justify-center px-12 relative overflow-hidden bg-gradient-to-br from-[#f4f5fb] to-[#e9ebf8]">
        <div className="absolute -top-40 -right-40 h-[28rem] w-[28rem]" style={{ background: 'radial-gradient(circle, rgba(69,72,152,0.14) 0%, rgba(69,72,152,0) 65%)' }} />
        <div className="absolute -bottom-48 -left-40 h-[32rem] w-[32rem]" style={{ background: 'radial-gradient(circle, rgba(255,106,31,0.16) 0%, rgba(255,106,31,0) 65%)' }} />

        <div className="relative z-10 w-full max-w-md">
          <motion.img
            src={icon}
            alt=""
            className="h-24 w-24 drop-shadow-xl"
            animate={{ y: [0, -8, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          />
          <h2 className="mt-8 text-3xl font-extrabold leading-tight text-gray-900">
            Convierte cada conversación
            <br />
            <span className="text-[#454898]">en una venta<span className="text-accent-500">.</span></span>
          </h2>
          <ul className="mt-10 space-y-6">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-accent-600 shadow-sm">
                  <Icon size={20} />
                </span>
                <span>
                  <strong className="flex items-center gap-2 text-sm text-gray-900">
                    {title}
                    <Check size={14} className="text-emerald-500" aria-hidden="true" />
                  </strong>
                  <span className="mt-0.5 block text-sm text-gray-500">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
