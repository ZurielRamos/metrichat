import type { ElementType, MouseEvent, ReactNode } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Piezas comunes de las vistas lista + detalle (comunicaciones, canales, campañas, plantillas,
 * flujos...). Mismo lenguaje visual que el sitio web: tarjetas rounded-3xl con borde, títulos en
 * negrita, iconos en tono de acento, chips y botones en píldora.
 */

// ── Panel de lista ────────────────────────────────────────────

export function ListPanel({
  title,
  count,
  action,
  toolbar,
  children,
  width = "w-80",
}: {
  title: string;
  count?: number;
  action?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
  width?: string;
}) {
  return (
    <div className={cn("flex shrink-0 flex-col border-r border-border bg-card", width)}>
      <div className="border-b border-border px-4 pt-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-foreground">
            {title}
            {count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">{count}</span>}
          </h2>
          {action}
        </div>
        {toolbar && <div className="mt-3 space-y-2">{toolbar}</div>}
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">{children}</div>
    </div>
  );
}

/** Botón redondo de crear, en color de acento. */
export function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-400 text-brand-900 shadow-md shadow-accent-500/30 transition hover:-translate-y-0.5 hover:bg-accent-300"
    >
      <Plus className="h-4 w-4" />
    </button>
  );
}

/** Icono de un elemento de lista (canal, tipo de campaña...). */
export function ItemIcon({ icon: Icon, className, iconClassName }: { icon: ElementType; className?: string; iconClassName?: string }) {
  return (
    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted", className)}>
      <Icon className={cn("h-4.5 w-4.5", iconClassName)} />
    </span>
  );
}

export function ListItem({
  active,
  onClick,
  onContextMenu,
  leading,
  title,
  subtitle,
  trailing,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors",
        active ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-700/30 dark:ring-brand-500/30" : "hover:bg-muted/70",
      )}
    >
      {leading}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm font-bold", active ? "text-brand-800 dark:text-brand-100" : "text-foreground")}>{title}</span>
        {subtitle && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>}
        {children}
      </span>
      {trailing}
    </button>
  );
}

export function ListEmpty({ icon: Icon, title, hint, action }: { icon: ElementType; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="m-2 rounded-2xl border border-dashed border-border px-4 py-8 text-center">
      <Icon className="mx-auto mb-2 h-7 w-7 text-muted-foreground/40" />
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

// ── Pestañas del detalle ──────────────────────────────────────

export interface TabDef {
  key: string;
  label: string;
  icon?: ElementType;
}

/** Barra de pestañas en píldora, para el encabezado del detalle. */
export function TabBar({ tabs, active, onChange, className }: { tabs: TabDef[]; active: string; onChange: (key: string) => void; className?: string }) {
  return (
    <div className={cn("flex shrink-0 items-center border-b border-border px-6 py-3", className)}>
      <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-muted p-1" role="tablist">
        {tabs.map(({ key, label, icon: Icon }) => {
          const on = key === active;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(key)}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                on ? "bg-card text-brand-700 shadow-sm dark:text-brand-100" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {Icon && <Icon className="h-3.5 w-3.5" />}
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Contenido del detalle ─────────────────────────────────────

/** Área desplazable del detalle con un ancho de lectura cómodo. */
export function DetailBody({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-6 py-6">
      <div className={cn("space-y-5", wide ? "max-w-5xl" : "max-w-3xl")}>{children}</div>
    </div>
  );
}

export function SectionCard({
  title,
  description,
  icon: Icon,
  action,
  children,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  icon?: ElementType;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-3xl border border-border bg-card p-6 shadow-sm", className)}>
      {(title || action) && (
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            {Icon && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Icon className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h3 className="text-base font-extrabold tracking-tight text-foreground">{title}</h3>}
              {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tone = "success" | "warning" | "danger" | "info" | "brand" | "neutral";

const TONES: Record<Tone, string> = {
  success: "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300",
  warning: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  danger: "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  info: "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  brand: "bg-brand-50 text-brand-700 dark:bg-brand-700/40 dark:text-brand-100",
  neutral: "bg-muted text-muted-foreground",
};

export function Pill({ tone = "neutral", children, icon: Icon, className }: { tone?: Tone; children: ReactNode; icon?: ElementType; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)}>
      {Icon && <Icon className="h-3 w-3" />}
      {children}
    </span>
  );
}

/** Indicador grande (calidad, límite, totales...). */
export function StatTile({ label, value, hint, icon: Icon, tone = "neutral" }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ElementType; tone?: Tone }) {
  const accent = tone === "neutral" ? "text-accent-600 dark:text-accent-400" : TONES[tone].split(" ").filter((c) => c.startsWith("text-") || c.startsWith("dark:text-")).join(" ");
  return (
    <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon && <Icon className={cn("h-3.5 w-3.5", accent)} />}
        {label}
      </p>
      <p className={cn("mt-1.5 text-2xl font-extrabold tracking-tight", tone === "neutral" ? "text-foreground" : accent)}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Lista de pares etiqueta / valor. */
export function KeyValueList({ items }: { items: { label: string; value: ReactNode; mono?: boolean }[] }) {
  return (
    <dl className="divide-y divide-border">
      {items.map((it) => (
        <div key={it.label} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-sm text-muted-foreground">{it.label}</dt>
          <dd className={cn("min-w-0 truncate text-right text-sm font-semibold text-foreground", it.mono && "font-mono text-xs font-medium")}>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Etiqueta de un dato (encima del valor). */
export function FieldLabel({ children }: { children: ReactNode }) {
  return <p className="mb-1.5 text-xs font-medium text-muted-foreground">{children}</p>;
}

/** Botones estándar del detalle. */
export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-full bg-accent-400 px-5 py-2.5 text-sm font-bold text-brand-900 shadow-md shadow-accent-500/25 transition hover:bg-accent-300 disabled:cursor-not-allowed disabled:opacity-50";
export const btnSecondary =
  "inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground shadow-sm transition hover:border-brand-300 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-brand-700/30 disabled:opacity-50";
export const inputBase =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-all hover:border-brand-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15";

/** Chips de filtro en píldora (uno activo a la vez). */
export function FilterChips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
            o.value === value ? "bg-brand-600 text-white shadow-sm" : "bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Buscador redondeado de los paneles de lista. */
export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <svg className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-full border border-transparent bg-muted py-2 pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-brand-300 focus:bg-card focus:ring-2 focus:ring-brand-500/20"
      />
    </div>
  );
}
