import { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Loader2, X } from "lucide-react";

export interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "default";
  /** If set, user must type this exact text to enable the confirm button */
  verificationText?: string;
  /** Placeholder for the verification input */
  verificationPlaceholder?: string;
  loading?: boolean;
}

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "default",
  verificationText,
  verificationPlaceholder,
  loading = false,
}: ConfirmModalProps) {
  const [inputValue, setInputValue] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setInputValue("");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);


  const needsVerification = !!verificationText;
  const isVerified = !needsVerification || inputValue === verificationText;
  const busy = loading || isProcessing;

  const handleConfirm = async () => {
    if (!isVerified || busy) return;
    setIsProcessing(true);
    try {
      await onConfirm();
    } finally {
      setIsProcessing(false);
    }
  };

  const variantStyles = {
    danger: {
      icon: "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400",
      button: "bg-red-600 hover:bg-red-700 text-white",
    },
    warning: {
      icon: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
      button: "bg-amber-600 hover:bg-amber-700 text-white",
    },
    default: {
      icon: "bg-brand-50 text-brand-600 dark:bg-brand-700 dark:text-brand-100",
      button: "bg-brand-800 hover:bg-brand-700 text-white",
    },
  };

  const styles = variantStyles[variant];

  return (
    <AnimatePresence>
      {open && (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <motion.div
        className="absolute inset-0 bg-brand-900/50"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={busy ? undefined : onClose}
      />
      {/* Modal */}
      <motion.div
        role="dialog"
        aria-modal="true"
        className="relative bg-card text-card-foreground rounded-2xl border border-border shadow-xl w-full max-w-sm mx-4 overflow-hidden"
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
        transition={{ type: "spring", stiffness: 380, damping: 30, mass: 0.8 }}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          disabled={busy}
          className="absolute top-3 right-3 p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Body */}
        <div className="px-5 pt-5 pb-4">
          <div className="flex items-start gap-3">
            <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${styles.icon}`}>
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              <h3 className="text-sm font-semibold text-foreground">{title}</h3>
              {description && (
                <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed">{description}</p>
              )}
            </div>
          </div>

          {/* Verification input */}
          {needsVerification && (
            <div className="mt-4">
              <p className="text-[11px] text-muted-foreground mb-1.5">
                Escribe <span className="font-mono font-semibold text-foreground">{verificationText}</span> para confirmar
              </p>
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={verificationPlaceholder || verificationText}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:border-brand-300 focus:ring-1 focus:ring-brand-200 font-mono placeholder:text-muted-foreground"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && isVerified) handleConfirm();
                }}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            onClick={handleConfirm}
            disabled={!isVerified || busy}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${styles.button}`}
          >
            {busy && <Loader2 className="h-3 w-3 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
      )}
    </AnimatePresence>
  );
}
