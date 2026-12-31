import { useState, type ElementType, type ReactNode } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";

/** En pantallas bajas los consejos empiezan plegados para dejar espacio al contenido del paso. */
const tallScreen = () => typeof window !== "undefined" && window.matchMedia("(min-height: 900px)").matches;

/**
 * Introducción de cada paso del importador: en qué paso vas, qué hacer y, opcionalmente,
 * consejos plegables. Va arriba del contenido del paso y ocupa poco alto.
 */
export function StepIntro({
  step,
  total,
  icon: Icon,
  title,
  children,
  tips,
  aside,
  tipsOpenByDefault,
}: {
  step: number;
  total: number;
  icon: ElementType;
  title: string;
  children: ReactNode;
  tips?: ReactNode[];
  aside?: ReactNode;
  /** Si no se indica, los consejos se muestran abiertos solo en pantallas altas. */
  tipsOpenByDefault?: boolean;
}) {
  const [open, setOpen] = useState(() => tipsOpenByDefault ?? tallScreen());
  const hasTips = !!tips && tips.length > 0;
  return (
    <div className="shrink-0 border-b border-border px-5 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 max-w-4xl flex-1 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold tracking-tight text-foreground">
              <span className="mr-2 text-[11px] font-bold uppercase tracking-wide text-accent-600 dark:text-accent-400">
                Paso {step} de {total}
              </span>
              {title}
            </h2>
            <div className="mt-0.5 text-sm leading-snug text-muted-foreground">{children}</div>
          </div>
        </div>
        {(aside || hasTips) && (
          <div className="flex shrink-0 items-center gap-2">
            {aside}
            {hasTips && (
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-brand-300 hover:bg-muted"
              >
                <Lightbulb className="h-3.5 w-3.5 text-accent-500" />
                {open ? "Ocultar consejos" : `Ver consejos (${tips!.length})`}
                <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />
              </button>
            )}
          </div>
        )}
      </div>
      {hasTips && open && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tips!.map((t, i) => (
            <li key={i} className="flex items-start gap-2 rounded-2xl bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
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
    <div className={`flex items-start gap-3 rounded-2xl border px-4 py-2.5 text-sm ${styles}`}>
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>}
      </div>
    </div>
  );
}
