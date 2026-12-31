import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, X } from "lucide-react";
import { inputBase, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import { DropdownSelect } from "@/components/ui/dropdown-select";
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
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl ${wide ? "max-w-2xl" : "max-w-lg"}`}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <h2 className="text-lg font-extrabold tracking-tight text-foreground">{title}</h2>
              <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex justify-end gap-2 border-t border-border px-6 py-4">{footer}</div>}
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
    <DropdownSelect
      id={id}
      tall
      className="w-full"
      value={value}
      onChange={onChange}
      placeholder={includeAll ? "Todas las categorías" : "Elige una categoría"}
      options={[
        { value: "", label: includeAll ? "Todas las categorías" : "Elige una categoría" },
        ...groups.flatMap((g) =>
          categories
            .filter((c) => c.parentId === g.id && (c.isActive || c.id === value))
            .map((c) => ({ value: c.id, label: c.name, group: g.name })),
        ),
      ]}
    />
  );
}
