import { AtSign, Type, User } from "lucide-react";
import { inputClass } from "@/components/form-ui";
import { FieldBlock } from "../wizard/guide";

export interface EmailSender {
  fromName: string;
  fromEmail: string;
  defaultSubject: string;
}

/** Remitente y asunto por defecto de un canal de email. */
export function EmailSenderFields({ value, onChange }: { value: EmailSender; onChange: (v: EmailSender) => void }) {
  return (
    <div className="space-y-4">
      <FieldBlock Icon={User} label="Nombre del remitente" hint="Es el nombre que verán tus contactos en su bandeja de correo." example="Mi Empresa">
        <input type="text" value={value.fromName} onChange={(e) => onChange({ ...value, fromName: e.target.value })} placeholder="Mi Empresa" className={inputClass} />
      </FieldBlock>
      <FieldBlock
        Icon={AtSign}
        label="Correo remitente"
        hint="Dirección desde la que se envía. Debe ser de un dominio que controles, porque tendrás que verificarlo en el siguiente paso."
        example="noreply@tu-dominio.com"
      >
        <input type="email" value={value.fromEmail} onChange={(e) => onChange({ ...value, fromEmail: e.target.value })} placeholder="noreply@tu-dominio.com" className={inputClass} />
      </FieldBlock>
      <FieldBlock Icon={Type} label="Asunto por defecto" hint="Se usa cuando envías un correo sin escribir asunto, por ejemplo desde una conversación. Es opcional." example="Nuevo mensaje">
        <input type="text" value={value.defaultSubject} onChange={(e) => onChange({ ...value, defaultSubject: e.target.value })} placeholder="Nuevo mensaje" className={inputClass} />
      </FieldBlock>
    </div>
  );
}

/** Guarda el remitente (Mailgun) y el asunto por defecto del canal. */
export async function saveEmailSender(
  api: { post: (u: string, b: unknown) => Promise<unknown>; put: (u: string, b: unknown) => Promise<unknown> },
  inbox: { id: string; tenantId: string; metadata: Record<string, any> | null },
  sender: EmailSender,
) {
  await api.post(`/email-config/inbox/${inbox.id}`, {
    tenantId: inbox.tenantId,
    fromEmail: sender.fromEmail,
    fromName: sender.fromName,
    provider: "mailgun",
  });
  await api.put(`/chats/inboxes/${inbox.id}`, { metadata: { ...inbox.metadata, defaultSubject: sender.defaultSubject } });
}
