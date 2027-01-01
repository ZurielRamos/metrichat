import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Fingerprint, Loader2, LogOut, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useAuth, type SessionResponse } from "@/context/AuthContext";
import { api } from "@/services/api";
import { Pill, SectionCard, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { RecoveryCodes, errorText, type ActivationResult, type TwoFactorStatus } from "@/components/security/shared";
import { StrongMethods, TotpEnroll, registerPasskey } from "@/components/security/StrongMethods";
import { BackupMethods } from "@/components/security/BackupMethods";
import { RecoveryAndPreference } from "@/components/security/RecoveryAndPreference";

/** Primera configuración: elegir un método fuerte (llave recomendada, o app autenticadora). */
function FirstSetup({ onActivated, graceUntil, onLater }: { onActivated: (r: ActivationResult) => void; graceUntil?: string | null; onLater: () => void }) {
  const [choice, setChoice] = useState<"passkey" | "totp" | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const passkeysSupported = typeof window !== "undefined" && !!window.PublicKeyCredential;

  const addPasskey = async () => {
    setBusy(true);
    try {
      onActivated(await registerPasskey(label.trim()));
    } catch (err) {
      toast.error(errorText(err, "No se pudo registrar la llave"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-foreground">Protege tu acceso a la plataforma</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Tu rol en la plataforma requiere un segundo paso al iniciar sesión. Elige tu método principal. Después podrás agregar más, incluidos el correo, WhatsApp y SMS como respaldo.
        </p>
        {graceUntil ? (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
            Tienes hasta el {new Date(graceUntil).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}. Después no podrás entrar al panel sin ella. Mientras tanto, las acciones críticas y el acceso a las cuentas de clientes están bloqueados.
          </p>
        ) : (
          <p className="mt-2 text-sm font-medium text-red-600">Hasta configurarla no tendrás acceso al panel.</p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={!passkeysSupported}
          onClick={() => setChoice("passkey")}
          className={`rounded-2xl border p-4 text-left transition ${choice === "passkey" ? "border-brand-500 ring-2 ring-brand-500/20" : "border-border hover:border-brand-300"} disabled:opacity-50`}
        >
          <Fingerprint className="h-5 w-5 text-brand-600" />
          <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-foreground">
            Llave de acceso <Pill tone="success">Recomendado</Pill>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {passkeysSupported ? "Huella, Face ID, Windows Hello o una llave física. Rápida y a prueba de sitios falsos." : "Tu navegador no admite llaves de acceso."}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setChoice("totp")}
          className={`rounded-2xl border p-4 text-left transition ${choice === "totp" ? "border-brand-500 ring-2 ring-brand-500/20" : "border-border hover:border-brand-300"}`}
        >
          <Smartphone className="h-5 w-5 text-brand-600" />
          <p className="mt-2 text-sm font-semibold text-foreground">App autenticadora</p>
          <p className="mt-1 text-xs text-muted-foreground">Google Authenticator, Microsoft Authenticator, 1Password o Authy.</p>
        </button>
      </div>

      {choice === "passkey" && (
        <div className="flex flex-wrap items-center gap-2">
          <input className={`${inputBase} max-w-[260px]`} maxLength={60} placeholder="Nombre (p. ej. MacBook, YubiKey)" value={label} onChange={(e) => setLabel(e.target.value)} />
          <button type="button" className={btnPrimary} disabled={busy} onClick={addPasskey}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />} Crear llave de acceso
          </button>
        </div>
      )}
      {choice === "totp" && <TotpEnroll onDone={onActivated} />}
      {graceUntil && (
        <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={onLater}>
          Configurar después
        </button>
      )}
    </div>
  );
}

/**
 * Verificación en dos pasos: primera configuración (obligatoria para el equipo de la plataforma) y
 * gestión de todos los métodos.
 */
export function TwoFactorSetup() {
  const { user, applySession, logout } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [pendingSession, setPendingSession] = useState<SessionResponse | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(() => {
    api.get<TwoFactorStatus>("/auth/2fa").then(({ data }) => setStatus(data)).catch(() => {});
  }, []);
  useEffect(() => load(), [load]);

  /** Si fue el primer método fuerte: mostrar los códigos y, al confirmar, usar la sesión verificada. */
  const onActivated = (r: ActivationResult) => {
    if (r.recoveryCodes) {
      setRecovery(r.recoveryCodes);
      setSaved(false);
      if (r.session) setPendingSession(r.session);
    }
    load();
  };

  const finish = () => {
    if (pendingSession) {
      const dest = applySession(pendingSession);
      toast.success("Verificación en dos pasos activada");
      navigate(dest === "/" ? "/admin" : dest, { replace: true });
      return;
    }
    setRecovery(null);
  };

  const reLogin = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const verified = !!user?.twoFactor?.verified;

  let body;
  if (!status) {
    body = <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  } else if (recovery) {
    body = (
      <SectionCard title="Guarda tus códigos de recuperación" description="Si pierdes tus dispositivos, cada código te deja entrar una vez. No los volverás a ver: guárdalos en tu gestor de contraseñas o en un lugar seguro.">
        <div className="space-y-4">
          <RecoveryCodes codes={recovery} />
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> Ya guardé mis códigos
          </label>
          <button type="button" className={btnPrimary} disabled={!saved} onClick={finish}>
            {pendingSession ? "Continuar al panel" : "Listo"}
          </button>
        </div>
      </SectionCard>
    );
  } else if (!status.required) {
    body = <SectionCard><p className="text-sm text-muted-foreground">La verificación en dos pasos es para el equipo de la plataforma. Tu cuenta no la necesita.</p></SectionCard>;
  } else if (!status.enabled) {
    body = (
      <SectionCard>
        <FirstSetup onActivated={onActivated} graceUntil={user?.twoFactor?.graceUntil} onLater={() => navigate("/admin")} />
      </SectionCard>
    );
  } else if (!verified) {
    body = (
      <SectionCard title="Vuelve a iniciar sesión" description="Tu verificación en dos pasos está activa, pero esta sesión no la ha pasado. Para usar el panel o cambiar tus métodos, inicia sesión de nuevo.">
        <button type="button" className={btnPrimary} onClick={reLogin}>
          <LogOut className="h-4 w-4" /> Iniciar sesión de nuevo
        </button>
      </SectionCard>
    );
  } else {
    body = (
      <>
        <SectionCard title="Métodos principales" description="Necesitas al menos uno. Te recomendamos tener dos (por ejemplo, la llave de tu computador y la app en el celular).">
          <StrongMethods status={status} onChanged={load} onActivated={onActivated} />
        </SectionCard>
        <SectionCard title="Respaldos" description="Sirven si no tienes a mano tus métodos principales. No pueden ser tu único método.">
          <BackupMethods status={status} onChanged={load} />
        </SectionCard>
        <SectionCard title="Recuperación y preferencias">
          <RecoveryAndPreference status={status} onChanged={load} onCodes={(codes) => { setRecovery(codes); setSaved(false); }} />
        </SectionCard>
        <button type="button" className={btnSecondary} onClick={() => navigate("/admin/profile")}>Volver a mi perfil</button>
      </>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 px-6 py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 dark:bg-brand-700/30 dark:text-brand-100">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Verificación en dos pasos</h1>
            <p className="text-sm text-muted-foreground">{user?.email}</p>
          </div>
        </div>
        {body}
        {!recovery && (
          <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={reLogin}>
            Cerrar sesión
          </button>
        )}
      </div>
    </div>
  );
}
