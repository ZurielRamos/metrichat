import type { ReactNode } from "react";
import { X } from "lucide-react";

export const inputClass =
  "w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-brand-300 focus:ring-1 focus:ring-brand-200";

export const primaryButton =
  "inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButton =
  "inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50";


/** Cascarón de modal de formulario (la confirmación de acciones usa ConfirmModal). */
export function ModalShell({
  title,
  onClose,
  children,
  busy = false,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  busy?: boolean;
  /** Para documentos largos (contratos, vistas previas). */
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-brand-900/60 backdrop-blur-sm" onClick={busy ? undefined : onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative max-h-[90vh] w-full overflow-y-auto rounded-3xl border border-border bg-card text-card-foreground shadow-2xl ${wide ? "max-w-3xl" : "max-w-md"}`}
      >
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-800 to-brand-900 px-6 py-4 text-white">
          <span className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full bg-accent-400/20 blur-3xl" />
          <div className="relative flex items-center justify-between gap-3">
            <h3 className="text-lg font-extrabold tracking-tight">{title}</h3>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={onClose}
              disabled={busy}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}
