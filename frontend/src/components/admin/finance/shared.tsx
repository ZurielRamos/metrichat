import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, X } from "lucide-react";
import { inputBase, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import type { FinanceCategory } from "@/services/finance";

export const fieldClass = inputBase;
export const labelClass = "mb-1.5 block text-xs font-medium text-muted-foreground";

/** Ventana lateral/centrada para formularios del módulo financiero. */
export function FinanceModal({
  open,
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl ${wide ? "max-w-2xl" : "max-w-lg"}`}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-foreground">{title}</h2>
              <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted" aria-label="Cerrar">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-border bg-muted/40 px-5 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Acción que exige un motivo escrito (anular, cancelar, reabrir). Queda en el registro.
 * Opcionalmente pide una fecha.
 */
export function ReasonModal({
  open,
  title,
  description,
  confirmLabel,
  danger,
  withDate,
  dateLabel = "Fecha",
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  withDate?: string;
  dateLabel?: string;
  onClose: () => void;
  onConfirm: (reason: string, date: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(withDate ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason("");
      setDate(withDate ?? "");
    }
  }, [open, withDate]);

  const submit = async () => {
    setBusy(true);
    try {
      await onConfirm(reason.trim(), date);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FinanceModal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy || reason.trim().length < 3 || (withDate !== undefined && !date)}
            onClick={submit}
            className={danger ? "inline-flex items-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50" : btnPrimary}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{description}</p>
      {withDate !== undefined && (
        <div>
          <label className={labelClass} htmlFor="reason-date">{dateLabel}</label>
          <input id="reason-date" type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      )}
      <div>
        <label className={labelClass} htmlFor="reason-text">Motivo</label>
        <textarea id="reason-text" rows={3} className={fieldClass} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Queda registrado en el historial" />
      </div>
    </FinanceModal>
  );
}

/** Selector de categoría agrupado por grupo (solo subcategorías del tipo indicado). */
export function CategorySelect({
  categories,
  kind,
  value,
  onChange,
  id,
  includeAll,
}: {
  categories: FinanceCategory[];
  kind?: "income" | "expense";
  value: string;
  onChange: (v: string) => void;
  id?: string;
  includeAll?: boolean;
}) {
  const groups = categories.filter((c) => !c.parentId && (!kind || c.kind === kind));
  return (
    <select id={id} className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{includeAll ? "Todas las categorías" : "Elige una categoría"}</option>
      {groups.map((g) => (
        <optgroup key={g.id} label={g.name}>
          {categories
            .filter((c) => c.parentId === g.id && (c.isActive || c.id === value))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}
