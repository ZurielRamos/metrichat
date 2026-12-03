import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { api } from "@/services/api";
import { inputClass, primaryButton, secondaryButton } from "@/components/form-ui";
import { Callout, FieldBlock, WizardIntro } from "../guide";

type State = "checking" | "pending" | "registered" | "unknown";

/**
 * Registro del número en la API. Solo hace falta cuando Meta lo deja en estado «pendiente»;
 * si ya está registrado (por ejemplo, un número de coexistencia) el paso solo lo confirma.
 */
export function RegisterStep({ inboxId, onDone }: { inboxId: string; onDone: () => void }) {
  const [state, setState] = useState<State>("checking");
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipping, setSkipping] = useState(false);

  useEffect(() => {
    let alive = true;
    api.get("/chats/whatsapp/status", { params: { inboxId } })
      .then(({ data }) => {
        if (!alive) return;
        const status = data?.phoneNumber?.status;
        setState(!status ? "unknown" : status === "PENDING" ? "pending" : "registered");
      })
      .catch(() => alive && setState("unknown"));
    return () => {
      alive = false;
    };
  }, [inboxId]);

  const register = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.post("/chats/whatsapp/register-phone", { inboxId, pin });
      onDone();
    } catch {
      setError("No se pudo registrar el número. Revisa que el PIN tenga 6 dígitos e inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  if (state === "checking") {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Comprobando el estado de tu número...
      </div>
    );
  }

  if (state !== "pending") {
    return (
      <div className="space-y-5">
        <WizardIntro Icon={ShieldCheck} color="text-green-600" bg="bg-green-50 dark:bg-green-500/15" title="Registro del número" description="Para enviar y recibir mensajes por la API, el número tiene que estar registrado." />
        {state === "registered" ? (
          <Callout tone="success" title="Tu número ya está registrado">
            <p>No tienes que hacer nada en este paso.</p>
          </Callout>
        ) : (
          <Callout tone="warn" title="No pudimos comprobar el estado del número">
            <p>Puedes continuar y revisarlo después en la pestaña Estado del canal.</p>
          </Callout>
        )}
        <button type="button" onClick={onDone} className={primaryButton}>
          <ArrowRight className="h-3.5 w-3.5" /> Continuar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <WizardIntro
        Icon={KeyRound}
        color="text-green-600"
        bg="bg-green-50 dark:bg-green-500/15"
        title="Registra tu número con un PIN"
        description="Tu número quedó autorizado, pero falta registrarlo en la API para poder enviar y recibir mensajes."
      />

      <FieldBlock
        Icon={KeyRound}
        label="PIN de 6 dígitos"
        hint="Invéntalo tú: son seis números. Funciona como verificación en dos pasos del número. Guárdalo en un lugar seguro, porque lo pedirá Meta si algún día mueves el número a otra plataforma."
        example="482913"
      >
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="000000"
          maxLength={6}
          aria-label="PIN de 6 dígitos"
          className={`${inputClass} w-40 font-mono tracking-[0.3em]`}
        />
      </FieldBlock>

      {error && (
        <Callout tone="warn" title="No se pudo registrar">
          <p>{error}</p>
        </Callout>
      )}

      <Callout tone="warn" title="Sin registro no funciona">
        <p>Mientras el número no esté registrado no podrá enviar ni recibir mensajes por la API. Si lo omites ahora, podrás hacerlo desde la pestaña Estado del canal.</p>
      </Callout>

      <div className="flex gap-3">
        <button type="button" onClick={() => { setSkipping(true); onDone(); }} disabled={saving || skipping} className={secondaryButton}>
          Omitir por ahora
        </button>
        <button type="button" onClick={register} disabled={pin.length !== 6 || saving} className={primaryButton}>
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {saving ? "Registrando..." : "Registrar número"}
        </button>
      </div>
    </div>
  );
}
