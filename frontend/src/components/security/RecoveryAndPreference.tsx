import { useState } from "react";
import { Fingerprint, KeyRound, Loader2, Star } from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { btnSecondary, inputBase } from "@/components/ui/module-ui";
import { api } from "@/services/api";
import type { TwoFactorMethod } from "@/context/AuthContext";
import { CodeInput, MethodRow, errorText, type TwoFactorStatus } from "./shared";

const LABELS: Partial<Record<TwoFactorMethod, string>> = {
  passkey: "Llave de acceso",
  totp: "App autenticadora",
  email: "Código por correo",
  whatsapp: "Código por WhatsApp",
  sms: "Código por SMS",
};

/** Regenerar los códigos de recuperación (con la app o una llave) y elegir el método que se ofrece primero. */
export function RecoveryAndPreference({ status, onChanged, onCodes }: { status: TwoFactorStatus; onChanged: () => void; onCodes: (codes: string[]) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const available: TwoFactorMethod[] = [
    ...(status.passkeys.length ? (["passkey"] as const) : []),
    ...(status.totp.enabled ? (["totp"] as const) : []),
    ...(status.email.enabled ? (["email"] as const) : []),
    ...(status.whatsapp.enabled && status.whatsapp.available ? (["whatsapp"] as const) : []),
    ...(status.sms.enabled && status.sms.available ? (["sms"] as const) : []),
  ];

  const regenerate = async (withPasskey: boolean) => {
    setBusy(true);
    try {
      let body: Record<string, unknown> = { code };
      if (withPasskey) {
        const { data: options } = await api.post("/auth/2fa/recovery-codes/options");
        body = { passkey: await startAuthentication({ optionsJSON: options }) };
      }
      const { data } = await api.post<{ recoveryCodes: string[] }>("/auth/2fa/recovery-codes", body);
      setCode("");
      onCodes(data.recoveryCodes);
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "No se pudieron generar los códigos"));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const setPreferred = async (method: string) => {
    try {
      await api.patch("/auth/2fa/preferred", { method });
      toast.success("Método preferido actualizado");
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "No se pudo cambiar"));
    }
  };

  return (
    <div className="divide-y divide-border">
      <MethodRow
        icon={<Star className="h-4 w-4" />}
        title="Método preferido"
        hint="El que te pediremos primero al iniciar sesión. Siempre puedes cambiar a otro."
        actions={
          <select className={`${inputBase} w-56`} value={status.preferred ?? ""} onChange={(e) => setPreferred(e.target.value)} aria-label="Método preferido">
            {available.map((m) => (
              <option key={m} value={m}>{LABELS[m]}</option>
            ))}
          </select>
        }
      />
      <MethodRow
        icon={<KeyRound className="h-4 w-4" />}
        title="Códigos de recuperación"
        hint={
          <>
            Te quedan <strong>{status.recoveryCodesLeft}</strong>. Sirven si pierdes tus dispositivos; cada uno se usa una vez.
            {status.recoveryCodesLeft <= 3 && <span className="text-red-600"> Genera unos nuevos pronto.</span>}
          </>
        }
      >
        <div className="ml-12 flex flex-wrap items-center gap-2">
          {status.totp.enabled && (
            <>
              <CodeInput id="regen-code" value={code} onChange={setCode} />
              <button type="button" className={btnSecondary} disabled={busy || code.length !== 6} onClick={() => regenerate(false)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Generar con la app
              </button>
            </>
          )}
          {status.passkeys.length > 0 && (
            <button type="button" className={btnSecondary} disabled={busy} onClick={() => regenerate(true)}>
              <Fingerprint className="h-4 w-4" /> Generar con mi llave
            </button>
          )}
        </div>
        <p className="ml-12 text-xs text-muted-foreground">Al generar códigos nuevos, los anteriores dejan de servir.</p>
      </MethodRow>
    </div>
  );
}
