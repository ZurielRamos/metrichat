import { useState, type ReactNode } from "react";
import { Check, Copy, Download } from "lucide-react";
import { btnSecondary, inputBase } from "@/components/ui/module-ui";
import type { SessionResponse, TwoFactorMethod } from "@/context/AuthContext";

/** WhatsApp o SMS. `pendingPhone`: cambio de número pedido y aún sin confirmar (el actual sigue activo). */
export interface PhoneMethodStatus {
  available: boolean;
  enabled: boolean;
  pending: boolean;
  phone: string | null;
  pendingPhone: string | null;
}

export interface TwoFactorStatus {
  required: boolean;
  enabled: boolean;
  enabledAt: string | null;
  preferred: TwoFactorMethod | null;
  recoveryCodesLeft: number;
  totp: { enabled: boolean };
  passkeys: { id: string; label: string; deviceType: string | null; backedUp: boolean; createdAt: string; lastUsedAt: string | null }[];
  email: { enabled: boolean; pending: boolean; address: string };
  whatsapp: PhoneMethodStatus;
  sms: PhoneMethodStatus;
}

/** Respuesta al agregar un método fuerte: si fue el primero, trae códigos de recuperación y una sesión verificada. */
export interface ActivationResult {
  recoveryCodes: string[] | null;
  session?: SessionResponse;
}

export const errorText = (err: unknown, fallback: string) => {
  const e = err as { name?: string; response?: { data?: { message?: string } } };
  if (e?.name === "NotAllowedError" || e?.name === "AbortError") return "Se canceló la llave de acceso.";
  if (e?.name === "InvalidStateError") return "Esta llave ya está registrada.";
  return e?.response?.data?.message ?? fallback;
};

/** Campo del código de 6 dígitos. Es texto (no NumberField): un código puede empezar por cero. */
export function CodeInput({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <input
      id={id}
      className={`${inputBase} max-w-[200px] text-center font-mono text-lg tracking-[0.4em]`}
      inputMode="numeric"
      autoComplete="one-time-code"
      placeholder="000000"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
    />
  );
}

export function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-4 font-mono text-sm">
        {codes.map((c) => (
          <span key={c} className="text-foreground">{c}</span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btnSecondary}
          onClick={() => {
            navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copiar
        </button>
        <button
          type="button"
          className={btnSecondary}
          onClick={() => {
            const href = URL.createObjectURL(new Blob([`Códigos de recuperación de Metri.chat\nCada código sirve una sola vez.\n\n${text}\n`], { type: "text/plain" }));
            const a = document.createElement("a");
            a.href = href;
            a.download = "metrichat-codigos-de-recuperacion.txt";
            a.click();
            URL.revokeObjectURL(href);
          }}
        >
          <Download className="h-4 w-4" /> Descargar
        </button>
      </div>
    </div>
  );
}

/** Fila de un método en la lista de seguridad. */
export function MethodRow({ icon, title, hint, badge, actions, children }: { icon: ReactNode; title: string; hint?: ReactNode; badge?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">{icon}</span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
              {title} {badge}
            </p>
            {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
