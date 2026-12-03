import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Megaphone, MessageSquare, Send, Settings2, Smartphone, Users } from "lucide-react";
import { api } from "@/services/api";
import type { ChannelInbox, WizardProps } from "../types";
import { NameField } from "./NameField";
import { Callout, WizardIntro } from "./guide";
import { WizardActions, WizardDone, WizardShell } from "./WizardShell";

const STEPS = [
  { title: "Datos del canal", desc: "Nombre con el que identificarás el canal", Icon: Settings2 },
  { title: "Listo", desc: "Ya puedes enviar campañas por SMS", Icon: Send },
];

export function SmsWizard({ slug, tenantId }: WizardProps) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ChannelInbox | null>(null);

  const create = async () => {
    setCreating(true);
    try {
      const { data } = await api.post<ChannelInbox>("/chats/inboxes", { tenantId, name: name.trim(), channel: "sms" });
      setCreated(data);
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
            { Icon: Megaphone, title: "Crear una campaña de SMS", text: "Envía un mensaje a un grupo de contactos desde Campañas." },
            { Icon: Users, title: "Asignar colaboradores", text: "Elige quién puede ver las respuestas que lleguen a este canal." },
          ]}
        />
      ) : (
        <div>
          <WizardIntro
            Icon={MessageSquare}
            color="text-sky-600"
            bg="bg-sky-50 dark:bg-sky-500/15"
            title="Canal de SMS"
            description="Envía mensajes de texto al celular de tus contactos. Sirve para avisos, recordatorios y promociones cortas."
            requirements={[
              { Icon: Smartphone, text: "Tus contactos deben tener un número de celular guardado." },
            ]}
          />
          <div className="space-y-5">
            <NameField value={name} onChange={setName} placeholder="Avisos de pago" example="Recordatorios, Promociones" />
            <Callout title="Solo escribe a quien lo autorizó">
              <p>Envía SMS únicamente a contactos que aceptaron recibir mensajes tuyos. Las campañas respetan el consentimiento guardado en cada contacto.</p>
            </Callout>
            <WizardActions onBack={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)} onNext={create} nextLabel="Crear canal" nextDisabled={!name.trim()} busy={creating} />
          </div>
        </div>
      )}
    </WizardShell>
  );
}
