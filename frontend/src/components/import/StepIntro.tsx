import type { ElementType, ReactNode } from "react";
import { Lightbulb } from "lucide-react";

/**
 * Introducción de cada paso del importador: en qué paso vas, qué hacer y, opcionalmente,
 * consejos. Va arriba del contenido del paso.
 */
export function StepIntro({
  step,
  total,
  icon: Icon,
  title,
  children,
  tips,
  aside,
}: {
  step: number;
  total: number;
  icon: ElementType;
  title: string;
  children: ReactNode;
  tips?: ReactNode[];
  aside?: ReactNode;
}) {
  return (
    <div className="shrink-0 border-b border-border px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 max-w-3xl items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-accent-600 dark:text-accent-400">
              Paso {step} de {total}
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold tracking-tight text-foreground">{title}</h2>
            <div className="mt-1 text-sm leading-relaxed text-muted-foreground">{children}</div>
          </div>
        </div>
        {aside}
      </div>
      {tips && tips.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tips.map((t, i) => (
            <li key={i} className="flex items-start gap-2 rounded-2xl bg-muted/50 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-500" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Aviso destacado dentro de un paso. */
export function Callout({ tone = "info", icon: Icon, title, children }: { tone?: "info" | "warning" | "success" | "danger"; icon?: ElementType; title?: ReactNode; children?: ReactNode }) {
  const styles = {
    info: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200",
    warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200",
    success: "border-green-200 bg-green-50 text-green-900 dark:border-green-500/25 dark:bg-green-500/10 dark:text-green-200",
    danger: "border-red-200 bg-red-50 text-red-900 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200",
  }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${styles}`}>
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>}
      </div>
    </div>
  );
}
