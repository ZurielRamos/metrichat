import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileText, Megaphone, Mic, Phone, PhoneCall, Settings2, Smartphone, Users } from "lucide-react";
import { api } from "@/services/api";
import type { ChannelInbox, WizardProps } from "../types";
import { CallVoiceField } from "../fields/CallVoiceField";
import { NameField } from "./NameField";
import { Callout, WizardIntro } from "./guide";
import { WizardActions, WizardDone, WizardShell } from "./WizardShell";

const STEPS = [
  { title: "Datos del canal", desc: "Nombre y voz de las llamadas", Icon: Settings2 },
  { title: "Listo", desc: "Ya puedes lanzar campañas de llamadas", Icon: PhoneCall },
];

export function CallWizard({ slug, tenantId }: WizardProps) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [voice, setVoice] = useState("Mariana");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ChannelInbox | null>(null);

  const create = async () => {
    setCreating(true);
    try {
      const { data } = await api.post<ChannelInbox>("/chats/inboxes", { tenantId, name: name.trim(), channel: "llamada" });
      const { data: withVoice } = await api.put<ChannelInbox>(`/chats/inboxes/${data.id}`, { metadata: { ...data.metadata, voice } });
      setCreated(withVoice);
    } catch {
      /* el interceptor de la app muestra el error */
    } finally {
      setCreating(false);
    }
  };

  return (
    <WizardShell slug={slug} steps={STEPS} current={created ? 2 : 1}>
      {created ? (
        <WizardDone
          slug={slug}
          inboxId={created.id}
          name={created.name}
          nextSteps={[
            { Icon: Megaphone, title: "Crear una campaña de llamadas", text: "Programa llamadas automáticas a un grupo de contactos desde Campañas." },
            { Icon: Users, title: "Asignar colaboradores", text: "Elige quién puede ver el resultado de las llamadas." },
          ]}
        />
      ) : (
        <div>
          <WizardIntro
            Icon={Phone}
            color="text-purple-600"
            bg="bg-purple-50 dark:bg-purple-500/15"
            title="Canal de llamadas"
            description="Realiza llamadas automáticas: una voz lee tu mensaje a cada contacto. Sirve para avisos, confirmaciones y recordatorios."
            requirements={[
              { Icon: Smartphone, text: "Tus contactos deben tener un número de teléfono guardado." },
              { Icon: FileText, text: "El texto que quieres que la voz lea en cada llamada." },
              { Icon: Mic, text: "Elegir la voz que mejor represente a tu marca." },
            ]}
          />
          <div className="space-y-5">
            <NameField value={name} onChange={setName} placeholder="Recordatorio de citas" example="Cobranza, Confirmaciones" />
            <CallVoiceField value={voice} onChange={setVoice} />
            <Callout tone="warn" title="Prueba antes de lanzar">
              <p>Haz primero una campaña con tu propio número para escuchar cómo suena el mensaje antes de llamar a tus contactos.</p>
            </Callout>
            <WizardActions onBack={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)} onNext={create} nextLabel="Crear canal" nextDisabled={!name.trim()} busy={creating} />
          </div>
        </div>
      )}
    </WizardShell>
  );
}
