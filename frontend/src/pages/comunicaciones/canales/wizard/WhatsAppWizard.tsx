import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bot, CreditCard, FileText, Image, KeyRound, Megaphone, MessageSquare, Plug, Rocket, Smartphone, Users } from "lucide-react";
import { api } from "@/services/api";
import type { ChannelInbox, WizardProps } from "../types";
import { useWhatsAppSignup, type ConnectionMode } from "../whatsapp/useWhatsAppSignup";
import { AgentsStep } from "./AgentsStep";
import { WizardDone, WizardShell, type WizardStep } from "./WizardShell";
import { ConnectStep } from "./whatsapp/ConnectStep";
import { ConnectionChoice } from "./whatsapp/ConnectionChoice";
import { RegisterStep } from "./whatsapp/RegisterStep";

type StepKey = "choose" | "connect" | "register" | "agents" | "done";

const STEP_INFO: Record<StepKey, WizardStep> = {
  choose: { title: "Tipo de número", desc: "Número nuevo o de la app Business", Icon: Smartphone },
  connect: { title: "Conectar con Meta", desc: "Autoriza tu número en la ventana de Meta", Icon: Plug },
  register: { title: "Registrar número", desc: "Protege el número con un PIN", Icon: KeyRound },
  agents: { title: "Agentes", desc: "Quién atiende este canal", Icon: Users },
  done: { title: "Listo", desc: "Tu canal está activo", Icon: Rocket },
};

/** Un número de la app Business ya está registrado, así que no pasa por el registro con PIN. */
const KEYS_BY_MODE: Record<ConnectionMode, StepKey[]> = {
  api: ["choose", "connect", "register", "agents", "done"],
  coexistence: ["choose", "connect", "agents", "done"],
};

/** Mensaje del servidor cuando es una respuesta de negocio (4xx); los errores internos no se muestran tal cual. */
function serverMessage(err: unknown): string | null {
  const res = (err as { response?: { status?: number; data?: { message?: unknown } } })?.response;
  const message = res?.data?.message;
  return res?.status && res.status < 500 && typeof message === "string" ? message : null;
}

export function WhatsAppWizard({ slug, tenantId }: WizardProps) {
  const navigate = useNavigate();
  const signup = useWhatsAppSignup();
  const [step, setStep] = useState<StepKey>("choose");
  const [mode, setMode] = useState<ConnectionMode | null>(null);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<ChannelInbox | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keys = KEYS_BY_MODE[mode ?? "coexistence"];
  const steps = keys.map((k) => STEP_INFO[k]);
  const current = Math.max(keys.indexOf(step), 0) + 1;

  const connect = async () => {
    if (!mode) return;
    setError(null);
    setConnecting(true);
    // La ventana de Meta se abre dentro de `launch`, directamente desde el clic.
    const result = await signup.launch(mode);
    if (!result.ok) {
      setError(result.message);
      setConnecting(false);
      return;
    }
    let inbox: ChannelInbox | null = null;
    try {
      // El canal se crea hasta que Meta confirma, para no dejar canales a medias si se cancela.
      inbox = (await api.post<ChannelInbox>("/chats/inboxes", { tenantId, name: name.trim(), channel: "whatsapp" })).data;
      const { data } = await api.post<ChannelInbox>("/chats/whatsapp/embedded-signup", {
        code: result.code,
        inboxId: inbox.id,
        phoneNumberId: result.phoneNumberId,
        wabaId: result.wabaId,
      });
      // Lo que se conectó de verdad manda sobre lo elegido: así los pasos siguientes son los correctos.
      const coexistence = !!data.metadata?.coexistence?.enabled;
      setMode(coexistence ? "coexistence" : "api");
      setCreated(data);
      setStep(coexistence ? "agents" : "register");
    } catch (err) {
      // El código de Meta es de un solo uso: si algo falla hay que repetir la ventana, así que no se conserva el canal.
      if (inbox) await api.delete(`/chats/inboxes/${inbox.id}`).catch(() => undefined);
      setError(serverMessage(err) ?? "No se pudo completar la conexión con Meta. Inténtalo de nuevo.");
    } finally {
      setConnecting(false);
    }
  };

  const isCoexistence = mode === "coexistence";

  return (
    <WizardShell slug={slug} steps={steps} current={current}>
      {step === "choose" && <ConnectionChoice value={mode} onChange={setMode} onNext={() => setStep("connect")} />}

      {step === "connect" && mode && (
        <ConnectStep
          mode={mode}
          name={name}
          onName={setName}
          configured={signup.configured}
          ready={signup.ready || signup.configError}
          connecting={connecting}
          error={error}
          onBack={() => setStep("choose")}
          onConnect={connect}
        />
      )}

      {step === "register" && created && <RegisterStep inboxId={created.id} onDone={() => setStep("agents")} />}

      {step === "agents" && created && <AgentsStep inboxId={created.id} tenantId={tenantId} onDone={() => setStep("done")} />}

      {step === "done" && created && (
        <WizardDone
          slug={slug}
          inboxId={created.id}
          name={created.name}
          message={
            isCoexistence
              ? "Sigues usando la app WhatsApp Business en tu celular. Tus contactos y el historial que compartiste se están importando: puede tardar varios minutos, y conviene dejar abierta la app en el celular mientras tanto."
              : "Ya puedes recibir mensajes en este número."
          }
          nextSteps={[
            {
              Icon: CreditCard,
              title: "Agregar un método de pago",
              text: "Meta cobra los mensajes que se envían por la API. Sin un método de pago, la cuenta no queda completamente activa.",
              href: "https://business.facebook.com/wa/manage/home/",
              hrefLabel: "Abrir WhatsApp Manager",
            },
            { Icon: MessageSquare, title: "Probar el canal", text: "Escríbele al número desde otro celular y mira cómo llega la conversación." },
            { Icon: FileText, title: "Crear plantillas", text: "Para escribir primero a un contacto, o pasadas 24 horas de su último mensaje, WhatsApp exige una plantilla aprobada por Meta." },
            ...(isCoexistence
              ? [{ Icon: Bot, title: "Configurar un bot", text: "Responde automáticamente desde esta plataforma sin tocar la app." }]
              : [{ Icon: Image, title: "Completar el perfil", text: "Sube la foto y la descripción de tu negocio desde la pestaña Estado." }]),
            { Icon: Megaphone, title: "Enviar una campaña", text: "Elige una plantilla aprobada y el grupo de contactos desde Campañas." },
          ]}
        />
      )}

      {step === "choose" && (
        <button type="button" onClick={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)} className="mt-4 text-xs text-muted-foreground hover:text-foreground">
          Elegir otro tipo de canal
        </button>
      )}
    </WizardShell>
  );
}
