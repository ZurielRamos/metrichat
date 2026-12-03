import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Lightbulb,
  Megaphone,
  PenLine,
  Rocket,
  Send,
  Settings2,
  ShieldCheck,
  Wrench,
  XCircle,
  Info,
} from "lucide-react";

/**
 * Piezas visuales del asistente «Crear plantilla de WhatsApp».
 * Son solo presentación: la lógica y el estado viven en WhatsAppTemplatesManager.
 * Estilo flat (colores sólidos, sin transparencias ni sombras) y animaciones
 * solo de transform/opacidad.
 */

// ─── Categorías ─────────────────────────────────────────────

export interface CategoryInfo {
  id: "MARKETING" | "UTILITY" | "AUTHENTICATION";
  label: string;
  icon: LucideIcon;
  /** Color del icono (tile). */
  tile: string;
  desc: string;
  examples: string[];
  /** Explicación que aparece al elegirla. */
  explain: string;
  /** Nombres sugeridos para la plantilla. */
  names: string[];
  /** Texto de ejemplo para arrancar. */
  sample: { body: string; examples: string[]; footer?: string };
}

export const CATEGORIES: CategoryInfo[] = [
  {
    id: "MARKETING",
    label: "Marketing",
    icon: Megaphone,
    tile: "bg-accent-100 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300",
    desc: "Promociones, ofertas y novedades para captar o reactivar clientes.",
    examples: ["Ofertas", "Lanzamientos", "Invitaciones"],
    explain:
      "Si el mensaje incluye cualquier contenido promocional, Meta lo clasifica como Marketing. Úsala cuando quieras vender o invitar a algo.",
    names: ["promo_temporada", "lanzamiento_producto"],
    sample: {
      body: "Hola {{1}}, esta semana tenemos {{2}} en todos nuestros productos. Aprovecha la promoción hasta el {{3}} y visítanos en la tienda.",
      examples: ["María", "20% de descuento", "viernes"],
      footer: "Responde STOP para dejar de recibir ofertas",
    },
  },
  {
    id: "UTILITY",
    label: "Utilidad",
    icon: Wrench,
    tile: "bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200",
    desc: "Avisos sobre algo que el cliente ya hizo o pidió: pedidos, pagos, citas.",
    examples: ["Pedido enviado", "Recordatorio de cita", "Pago recibido"],
    explain:
      "Debe tratar de una acción que el cliente ya realizó. Si incluye promociones, Meta puede cambiarla a Marketing.",
    names: ["confirmacion_pedido", "recordatorio_cita"],
    sample: {
      body: "Hola {{1}}, tu pedido #{{2}} ya fue enviado y llegará el {{3}}. Puedes seguirlo con la guía {{4}} en la página de la transportadora.",
      examples: ["María", "12345", "martes", "SER-98765"],
    },
  },
  {
    id: "AUTHENTICATION",
    label: "Autenticación",
    icon: ShieldCheck,
    tile: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    desc: "Códigos de un solo uso para verificar la identidad de una persona.",
    examples: ["Código de acceso", "Verificar teléfono"],
    explain:
      "Solo para códigos de verificación. Meta no permite enlaces, emojis ni contenido promocional en este tipo.",
    names: ["codigo_verificacion"],
    sample: {
      body: "Tu código de verificación es {{1}}. No lo compartas con nadie.",
      examples: ["482913"],
    },
  },
];

export const categoryInfo = (id: string): CategoryInfo =>
  CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];

// ─── Encabezados y avisos ───────────────────────────────────

/** Cabecera de cada paso: icono grande + título + una línea de contexto. */
export function StepIntro({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3.5">
      <motion.span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-800 text-white"
        initial={{ scale: 0.7, rotate: -8, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 380, damping: 22 }}
      >
        <Icon className="h-5 w-5" />
      </motion.span>
      <div>
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

const BANNER_TONES = {
  brand: "border-brand-100 bg-brand-50 text-brand-900 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-brand-100",
  accent: "border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-500/25 dark:bg-accent-500/10 dark:text-accent-300",
  warn: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300",
} as const;

export function InfoBanner({
  icon: Icon = Info,
  title,
  tone = "brand",
  children,
}: {
  icon?: LucideIcon;
  title?: string;
  tone?: keyof typeof BANNER_TONES;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex gap-3 rounded-xl border p-3.5 ${BANNER_TONES[tone]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="text-xs leading-relaxed">
        {title && <p className="mb-0.5 text-[13px] font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/** Título numerado de una sección del formulario. */
export function SectionTitle({
  n,
  icon: Icon,
  title,
  required,
  optional,
  tooltip,
}: {
  n: number;
  icon: LucideIcon;
  title: string;
  required?: boolean;
  optional?: boolean;
  tooltip?: React.ReactNode;
}) {
  return (
    <div className="mb-1 flex items-center gap-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-[11px] font-bold text-brand-800 dark:bg-brand-500/20 dark:text-brand-200">
        {n}
      </span>
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="text-sm font-semibold text-foreground">{title}</span>
      {required && <span className="text-xs text-red-500">*</span>}
      {optional && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Opcional</span>
      )}
      {tooltip}
    </div>
  );
}

/** Consejo breve con bombilla. */
export function Tip({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
      <Lightbulb className="mt-px h-3.5 w-3.5 shrink-0 text-accent-500" />
      <span>{children}</span>
    </p>
  );
}

// ─── Paso 1: categorías y proceso ───────────────────────────

export function CategoryCard({
  info,
  selected,
  onSelect,
}: {
  info: CategoryInfo;
  selected: boolean;
  onSelect: () => void;
}) {
  const Icon = info.icon;
  return (
    <motion.button
      type="button"
      onClick={onSelect}
      whileTap={{ scale: 0.98 }}
      className={`relative rounded-xl border-2 p-4 text-left transition-colors ${
        selected
          ? "border-brand-800 bg-brand-50 dark:border-brand-300 dark:bg-brand-500/10"
          : "border-border bg-card hover:border-brand-300"
      }`}
    >
      {selected && (
        <motion.span
          className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-800 text-white"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 500, damping: 22 }}
        >
          <Check className="h-3 w-3" />
        </motion.span>
      )}
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${info.tile}`}>
        <Icon className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-foreground">{info.label}</p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{info.desc}</p>
      <div className="mt-2.5 flex flex-wrap gap-1">
        {info.examples.map((e) => (
          <span key={e} className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {e}
          </span>
        ))}
      </div>
    </motion.button>
  );
}

/** Proceso completo, de configurar a usar. Se muestra en el panel derecho del paso 1. */
export function ProcessTimeline() {
  const items: Array<{ icon: LucideIcon; title: string; text: string }> = [
    { icon: Settings2, title: "Configura", text: "Eliges la categoría, el nombre y el idioma." },
    { icon: PenLine, title: "Redacta", text: "Escribes el mensaje y, si quieres, agregas variables y botones." },
    { icon: Clock, title: "Meta la revisa", text: "Normalmente tarda unos minutos; puede llegar a 24 horas." },
    { icon: Rocket, title: "Úsala", text: "Cuando esté aprobada, la envías desde una conversación o una campaña." },
  ];
  return (
    <div>
      <h4 className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cómo funciona</h4>
      <ol className="relative space-y-5">
        <span className="absolute bottom-3 left-[15px] top-3 w-px bg-border" aria-hidden />
        {items.map(({ icon: Icon, title, text }, i) => (
          <motion.li
            key={title}
            className="relative flex gap-3"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.08 * i, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <span
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                i === 0 ? "bg-brand-800 text-white" : "border border-border bg-card text-muted-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="pt-0.5">
              <p className="text-sm font-semibold text-foreground">{title}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{text}</p>
            </div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

// ─── Paso 3: revisión ───────────────────────────────────────

export interface CheckItem {
  ok: boolean;
  /** Si no es ok y es solo una advertencia (no bloquea el envío). */
  warn?: boolean;
  label: string;
  hint?: string;
}

export function Checklist({ items }: { items: CheckItem[] }) {
  return (
    <ul className="space-y-2">
      {items.map((it, i) => {
        const Icon = it.ok ? CheckCircle2 : it.warn ? AlertTriangle : XCircle;
        const color = it.ok
          ? "text-green-600 dark:text-green-400"
          : it.warn
            ? "text-amber-600 dark:text-amber-400"
            : "text-red-500";
        return (
          <motion.li
            key={it.label}
            className="flex items-start gap-2.5"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 * i, duration: 0.25 }}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} />
            <div>
              <p className="text-sm font-medium text-foreground">{it.label}</p>
              {it.hint && <p className="text-[11px] text-muted-foreground">{it.hint}</p>}
            </div>
          </motion.li>
        );
      })}
    </ul>
  );
}

/** Qué pasa después de enviar. */
export function NextSteps() {
  const steps: Array<{ icon: LucideIcon; title: string; text: string; tone: string }> = [
    { icon: Send, title: "Enviada a Meta", text: "Aparece en tu lista como «En revisión».", tone: "bg-brand-100 text-brand-800 dark:bg-brand-500/20 dark:text-brand-200" },
    { icon: Clock, title: "Revisión", text: "Meta la revisa: unos minutos, hasta 24 horas.", tone: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
    { icon: BadgeCheck, title: "Aprobada", text: "Pasa a «Activa» y ya puedes enviarla.", tone: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300" },
  ];
  return (
    <div className="grid grid-cols-3 gap-3">
      {steps.map(({ icon: Icon, title, text, tone }, i) => (
        <motion.div
          key={title}
          className="rounded-xl border border-border bg-card p-3.5"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 * i, duration: 0.3 }}
        >
          <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone}`}>
            <Icon className="h-4.5 w-4.5" />
          </span>
          <p className="mt-2.5 text-[13px] font-semibold text-foreground">{title}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{text}</p>
        </motion.div>
      ))}
    </div>
  );
}

export const REJECTION_TIPS = [
  "Variables sin ejemplo o con ejemplos poco realistas.",
  "Contenido promocional en una plantilla de Utilidad.",
  "Enlaces acortados (bit.ly y similares).",
  "Faltas de ortografía o texto confuso.",
];
