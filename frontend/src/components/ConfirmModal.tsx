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
      button: "bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/25",
    },
    warning: {
      icon: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
      button: "bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/25",
    },
    default: {
      icon: "bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400",
      button: "bg-accent-400 hover:bg-accent-300 text-brand-900 shadow-lg shadow-accent-500/30",
    },
  };

  const styles = variantStyles[variant];

  return (
    <AnimatePresence>
      {open && (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <motion.div
        className="absolute inset-0 bg-brand-900/60 backdrop-blur-sm"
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
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-2xl"
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
        transition={{ type: "spring", stiffness: 380, damping: 30, mass: 0.8 }}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          disabled={busy}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Body */}
        <div className="px-6 pt-6 pb-5">
          <div className="flex items-start gap-4 pr-6">
            <div className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 ${styles.icon}`}>
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0 pt-1">
              <h3 className="text-lg font-extrabold tracking-tight text-foreground">{title}</h3>
              {description && (
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
              )}
            </div>
          </div>

          {/* Verification input */}
          {needsVerification && (
            <div className="mt-5">
              <p className="mb-2 text-xs text-muted-foreground">
                Escribe <span className="font-mono font-semibold text-foreground">{verificationText}</span> para confirmar
              </p>
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={verificationPlaceholder || verificationText}
                className="h-11 w-full rounded-xl border border-border bg-background px-3.5 font-mono text-sm text-foreground placeholder:text-muted-foreground transition-all focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && isVerified) handleConfirm();
                }}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            onClick={handleConfirm}
            disabled={!isVerified || busy}
            className={`flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles.button}`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
      )}
    </AnimatePresence>
  );
}
