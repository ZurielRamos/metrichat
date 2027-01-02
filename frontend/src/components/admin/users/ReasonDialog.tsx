import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { ModalShell } from "@/components/form-ui";
import { btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { cn } from "@/lib/utils";

/**
 * Confirmación de una acción de soporte sobre una persona. Pide el motivo, que queda en el registro
 * de auditoría junto con quién y cuándo.
 */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  danger,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason("");
  }, [open]);
  if (!open) return null;

  const submit = async () => {
    setBusy(true);
    try {
      await onConfirm(reason.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={title} onClose={onClose} busy={busy}>
      <div className="space-y-4 px-6 py-5">
        <p className="text-sm text-muted-foreground">{description}</p>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-foreground">Motivo</span>
          <textarea
            rows={3}
            maxLength={500}
            autoFocus
            className={inputBase}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Por ejemplo: la persona escribió a soporte porque no puede entrar (ticket #123)"
          />
          <span className="mt-1 block text-[11px] text-muted-foreground">Queda en el registro de auditoría, con tu nombre y la fecha.</span>
        </label>
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
        <button type="button" className={btnSecondary} onClick={onClose} disabled={busy}>
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy || reason.trim().length < 5}
          onClick={submit}
          className={cn(btnPrimary, danger && "bg-red-600 text-white shadow-red-600/25 hover:bg-red-700")}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
