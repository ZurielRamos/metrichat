import { useState } from "react";
import { Fingerprint, Loader2, Plus, Smartphone, Trash2 } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Pill, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { api } from "@/services/api";
import { CodeInput, MethodRow, errorText, type ActivationResult, type TwoFactorStatus } from "./shared";

/** Registra una llave de acceso con el navegador. Devuelve el resultado (si fue el primer método, trae los códigos). */
export async function registerPasskey(label: string): Promise<ActivationResult> {
  const { data: options } = await api.post("/auth/2fa/passkeys/options");
  const response = await startRegistration({ optionsJSON: options });
  const { data } = await api.post<ActivationResult>("/auth/2fa/passkeys", { response, label });
  return data;
}

/** Paso a paso de la app autenticadora: QR, clave manual y confirmación. */
export function TotpEnroll({ onDone, onCancel }: { onDone: (r: ActivationResult) => void; onCancel?: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [showSecret, setShowSecret] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      setSetup((await api.post("/auth/2fa/setup")).data);
    } catch (err) {
      toast.error(errorText(err, "No se pudo iniciar la configuración"));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    setBusy(true);
    try {
      onDone((await api.post<ActivationResult>("/auth/2fa/enable", { code })).data);
    } catch (err) {
      toast.error(errorText(err, "El código no es válido"));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  if (!setup) {
    return (
      <div className="flex gap-2">
        <button type="button" className={btnPrimary} disabled={busy} onClick={start}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />} Configurar app autenticadora
        </button>
        {onCancel && <button type="button" className={btnSecondary} onClick={onCancel}>Cancelar</button>}
      </div>
    );
  }
  return (
    <ol className="space-y-4 rounded-2xl border border-border p-4 text-sm">
      <li>
        <p className="font-semibold text-foreground">1. Escanea el código con Google Authenticator, Microsoft Authenticator, 1Password o Authy</p>
        <img src={setup.qrDataUrl} alt="Código QR para la app autenticadora" className="mt-3 h-44 w-44 rounded-xl border border-border bg-white p-2" />
        <button type="button" className="mt-2 text-xs text-brand-600 hover:underline" onClick={() => setShowSecret((v) => !v)}>
          {showSecret ? "Ocultar la clave" : "¿No puedes escanear? Escribe la clave a mano"}
        </button>
        {showSecret && <p className="mt-1 break-all font-mono text-xs text-foreground">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</p>}
      </li>
      <li>
        <label className="font-semibold text-foreground" htmlFor="totp-code">2. Escribe el código de 6 dígitos que muestra la app</label>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <CodeInput id="totp-code" value={code} onChange={setCode} />
          <button type="button" className={btnPrimary} disabled={busy || code.length !== 6} onClick={confirm}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Activar
          </button>
          {onCancel && <button type="button" className={btnSecondary} onClick={onCancel}>Cancelar</button>}
        </div>
      </li>
    </ol>
  );
}

/** Llaves de acceso y app autenticadora de una persona con la verificación activa. */
export function StrongMethods({ status, onChanged, onActivated }: { status: TwoFactorStatus; onChanged: () => void; onActivated: (r: ActivationResult) => void }) {
  const [label, setLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const [addingTotp, setAddingTotp] = useState(false);
  const [removing, setRemoving] = useState<{ kind: "passkey"; id: string; label: string } | { kind: "totp" } | null>(null);
  const strongCount = status.passkeys.length + (status.totp.enabled ? 1 : 0);

  const addPasskey = async () => {
    setAdding(true);
    try {
      const r = await registerPasskey(label.trim());
      toast.success("Llave de acceso agregada");
      setLabel("");
      onActivated(r);
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "No se pudo registrar la llave"));
    } finally {
      setAdding(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await api.delete(removing.kind === "totp" ? "/auth/2fa/totp" : `/auth/2fa/passkeys/${removing.id}`);
      toast.success("Método quitado");
      setRemoving(null);
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "No se pudo quitar el método"));
    }
  };

  return (
    <div className="divide-y divide-border">
      <MethodRow
        icon={<Fingerprint className="h-4 w-4" />}
        title="Llaves de acceso"
        badge={<Pill tone="success">Recomendado</Pill>}
        hint="Huella, Face ID, Windows Hello o una llave física (YubiKey). La más segura: no funciona en sitios falsos."
      >
        {status.passkeys.map((k) => (
          <div key={k.id} className="ml-12 flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm">
            <div>
              <p className="text-foreground">{k.label}</p>
              <p className="text-xs text-muted-foreground">
                {k.deviceType === "multiDevice" ? "Sincronizada" : "En este dispositivo o llave"} · agregada el {new Date(k.createdAt).toLocaleDateString("es-CO")}
                {k.lastUsedAt && ` · último uso ${new Date(k.lastUsedAt).toLocaleDateString("es-CO")}`}
              </p>
            </div>
            <button type="button" aria-label={`Quitar ${k.label}`} disabled={strongCount < 2} title={strongCount < 2 ? "Es tu único método fuerte" : undefined} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40" onClick={() => setRemoving({ kind: "passkey", id: k.id, label: k.label })}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <div className="ml-12 flex flex-wrap gap-2">
          <input className={`${inputBase} max-w-[240px]`} maxLength={60} placeholder="Nombre (p. ej. MacBook, YubiKey)" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button type="button" className={btnSecondary} disabled={adding} onClick={addPasskey}>
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Agregar llave
          </button>
        </div>
      </MethodRow>

      <MethodRow
        icon={<Smartphone className="h-4 w-4" />}
        title="App autenticadora"
        badge={status.totp.enabled ? <Pill tone="success">Activa</Pill> : undefined}
        hint="Código de 6 dígitos que cambia cada 30 segundos."
        actions={
          status.totp.enabled ? (
            <button type="button" className={btnSecondary} disabled={strongCount < 2} title={strongCount < 2 ? "Es tu único método fuerte" : undefined} onClick={() => setRemoving({ kind: "totp" })}>
              Quitar
            </button>
          ) : !addingTotp ? (
            <button type="button" className={btnSecondary} onClick={() => setAddingTotp(true)}>Configurar</button>
          ) : undefined
        }
      >
        {!status.totp.enabled && addingTotp && (
          <div className="ml-12">
            <TotpEnroll
              onCancel={() => setAddingTotp(false)}
              onDone={(r) => {
                toast.success("App autenticadora activada");
                setAddingTotp(false);
                onActivated(r);
                onChanged();
              }}
            />
          </div>
        )}
      </MethodRow>

      <ConfirmModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title={removing?.kind === "totp" ? "Quitar la app autenticadora" : `Quitar la llave "${removing && "label" in removing ? removing.label : ""}"`}
        description="Ya no podrás usar este método para entrar. Tus otros métodos siguen funcionando."
        confirmLabel="Quitar"
        variant="danger"
      />
    </div>
  );
}
