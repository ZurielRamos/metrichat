import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, type LucideIcon } from "lucide-react";

/** Cabecera de un paso: ícono del canal, qué hace y qué se necesita antes de empezar. */
export function WizardIntro({
  Icon,
  color,
  bg,
  title,
  description,
  requirements,
}: {
  Icon: LucideIcon | ((p: { className?: string }) => ReactNode);
  color: string;
  bg: string;
  title: string;
  description: string;
  requirements?: Array<{ Icon: LucideIcon; text: string }>;
}) {
  return (
    <div className="mb-6">
      <div className="flex items-start gap-3">
        <div className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${bg}`}>
          <Icon className={`h-5 w-5 ${color}`} />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-foreground leading-tight tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground mt-1">{description}</p>
        </div>
      </div>
      {requirements && requirements.length > 0 && (
        <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-4">
          <p className="text-xs font-semibold text-foreground mb-2">Antes de empezar, ten a mano</p>
          <ul className="space-y-1.5">
            {requirements.map(({ Icon: ReqIcon, text }) => (
              <li key={text} className="flex items-start gap-2 text-xs text-muted-foreground">
                <ReqIcon className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand-600 dark:text-brand-300" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Campo con ícono, para qué sirve y un ejemplo. */
export function FieldBlock({
  Icon,
  label,
  hint,
  example,
  children,
}: {
  Icon: LucideIcon;
  label: string;
  hint: string;
  example?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="flex items-center gap-1.5 text-sm font-medium text-foreground mb-1">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        {label}
      </label>
      <p className="text-xs text-muted-foreground mb-1.5">
        {hint}
        {example && <span className="text-foreground/70"> Ejemplo: {example}</span>}
      </p>
      {children}
    </div>
  );
}

const TONES = {
  info: { box: "border-sky-200 bg-sky-50 dark:border-sky-500/25 dark:bg-sky-500/10", text: "text-sky-800 dark:text-sky-200", Icon: Info },
  warn: { box: "border-amber-200 bg-amber-50 dark:border-amber-500/25 dark:bg-amber-500/10", text: "text-amber-800 dark:text-amber-200", Icon: AlertTriangle },
  success: { box: "border-green-200 bg-green-50 dark:border-green-500/25 dark:bg-green-500/10", text: "text-green-800 dark:text-green-200", Icon: CheckCircle2 },
} as const;

/** Aviso con ícono: información, advertencia o confirmación. */
export function Callout({ tone = "info", title, children }: { tone?: keyof typeof TONES; title?: string; children: ReactNode }) {
  const { box, text, Icon } = TONES[tone];
  return (
    <div className={`flex gap-2.5 rounded-2xl border p-3 ${box}`}>
      <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${text}`} />
      <div className={`text-xs ${text}`}>
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        <div className="space-y-1">{children}</div>
      </div>
    </div>
  );
}

/** Lista numerada de instrucciones con ícono por paso. */
export function HowTo({ title, steps }: { title: string; steps: Array<{ Icon: LucideIcon; text: ReactNode }> }) {
  return (
    <div className="rounded-2xl border border-border p-4">
      <p className="text-xs font-semibold text-foreground mb-3">{title}</p>
      <ol className="space-y-3">
        {steps.map(({ Icon, text }, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="h-6 w-6 rounded-full bg-brand-50 dark:bg-brand-500/15 flex items-center justify-center shrink-0">
              <Icon className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" />
            </span>
            <span className="text-xs text-muted-foreground pt-1">
              <span className="font-semibold text-foreground">{i + 1}. </span>
              {text}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Vista previa de cómo verá el destinatario el mensaje. */
export function Preview({ Icon, label, children }: { Icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground mb-2">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </p>
      {children}
    </div>
  );
}
