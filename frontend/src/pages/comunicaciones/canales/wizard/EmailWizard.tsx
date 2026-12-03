import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AtSign, BadgeCheck, Copy, FileText, Globe, Mail, Megaphone, Server, ShieldCheck, UserCheck } from "lucide-react";
import { api } from "@/services/api";
import { primaryButton } from "@/components/form-ui";
import type { ChannelInbox, WizardProps } from "../types";
import { EmailSenderFields, saveEmailSender, type EmailSender } from "../fields/EmailSenderFields";
import { EmailDomainPanel } from "../fields/EmailDomainPanel";
import { NameField } from "./NameField";
import { Callout, HowTo, Preview, WizardIntro } from "./guide";
import { WizardActions, WizardDone, WizardShell } from "./WizardShell";

const STEPS = [
  { title: "Remitente", desc: "Nombre del canal y correo desde el que se envía", Icon: AtSign },
  { title: "Verificar dominio", desc: "Publica los registros DNS de tu dominio", Icon: ShieldCheck },
  { title: "Listo", desc: "Ya puedes enviar campañas por email", Icon: BadgeCheck },
];

export function EmailWizard({ slug, tenantId }: WizardProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [sender, setSender] = useState<EmailSender>({ fromName: "", fromEmail: "", defaultSubject: "" });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<ChannelInbox | null>(null);

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.fromEmail);
  const domain = sender.fromEmail.split("@")[1] || "";

  const create = async () => {
    setCreating(true);
    try {
      // Si el canal ya se creó y falló el guardado del remitente, se reintenta sin duplicarlo.
      const data = created ?? (await api.post<ChannelInbox>("/chats/inboxes", { tenantId, name: name.trim(), channel: "email_transaccional" })).data;
      setCreated(data);
      await saveEmailSender(api, data, sender);
      setStep(2);
    } catch {
      /* el interceptor de la app muestra el error */
    } finally {
      setCreating(false);
    }
  };

  return (
    <WizardShell slug={slug} steps={STEPS} current={step}>
      {step === 1 && (
        <div>
          <WizardIntro
            Icon={Mail}
            color="text-orange-600"
            bg="bg-orange-50 dark:bg-orange-500/15"
            title="Canal de email"
            description="Envía correos y campañas desde tu propio dominio, para que tus contactos vean tu marca como remitente."
            requirements={[
              { Icon: Globe, text: "Un dominio propio, por ejemplo tu-dominio.com." },
              { Icon: Server, text: "Acceso al panel donde administras el DNS de ese dominio (tu proveedor de dominio o hosting)." },
              { Icon: UserCheck, text: "Saber con qué nombre quieres que te identifiquen tus contactos." },
            ]}
          />
          <div className="space-y-5">
            <NameField value={name} onChange={setName} placeholder="Newsletter mensual" example="Notificaciones, Promociones" />
            <EmailSenderFields value={sender} onChange={setSender} />
            <Preview Icon={Mail} label="Así verá tu contacto el remitente">
              <div className="rounded-lg bg-muted p-3 text-xs">
                <p className="text-muted-foreground">
                  De: <span className="font-semibold text-foreground">{sender.fromName.trim() || "Mi Empresa"}</span>{" "}
                  <span className="text-muted-foreground">&lt;{sender.fromEmail.trim() || "noreply@tu-dominio.com"}&gt;</span>
                </p>
                <p className="text-muted-foreground mt-1">
                  Asunto: <span className="text-foreground">{sender.defaultSubject.trim() || "Nuevo mensaje"}</span>
                </p>
              </div>
            </Preview>
            <WizardActions
              onBack={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)}
              onNext={create}
              nextLabel="Crear y continuar"
              nextDisabled={!name.trim() || !sender.fromName.trim() || !emailOk}
              busy={creating}
            />
          </div>
        </div>
      )}
      {step === 2 && created && (
        <div className="space-y-5">
          <WizardIntro
            Icon={ShieldCheck}
            color="text-orange-600"
            bg="bg-orange-50 dark:bg-orange-500/15"
            title="Verifica tu dominio"
            description={`Para que los correos de ${domain || "tu dominio"} lleguen a la bandeja principal y no a spam, hay que demostrar que el dominio es tuyo.`}
          />
          <HowTo
            title="Cómo hacerlo"
            steps={[
              { Icon: Copy, text: "Copia cada registro de la lista de abajo (tipo, nombre y valor)." },
              { Icon: Server, text: "Entra al panel de DNS de tu dominio y crea un registro nuevo por cada uno, con los mismos datos." },
              { Icon: BadgeCheck, text: "Vuelve aquí y pulsa «Verificar dominio». Los registros marcados como verificados ya están listos." },
            ]}
          />
          <Callout tone="warn" title="Puede tardar">
            <p>Los cambios de DNS pueden tardar desde unos minutos hasta 48 horas en propagarse. Si aún aparece pendiente, puedes continuar y verificar luego desde los ajustes del canal.</p>
          </Callout>
          <EmailDomainPanel inboxId={created.id} domain={domain} />
          <button type="button" onClick={() => setStep(3)} className={primaryButton}>
            Continuar
          </button>
        </div>
      )}
      {step === 3 && created && (
        <WizardDone
          slug={slug}
          inboxId={created.id}
          name={created.name}
          message="Si todavía no verificaste el dominio, hazlo desde sus ajustes antes de enviar."
          nextSteps={[
            { Icon: FileText, title: "Crear una plantilla de correo", text: "Diseña el correo con el editor visual en Plantillas." },
            { Icon: Megaphone, title: "Enviar una campaña", text: "Elige la plantilla y el grupo de contactos desde Campañas." },
          ]}
        />
      )}
    </WizardShell>
  );
}
