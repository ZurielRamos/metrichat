import { useEffect, useState } from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { api } from "@/services/api";
import { notifyChannelsChanged } from "../channelEvents";
import type { ChannelInbox } from "../types";
import { EmailSenderFields, saveEmailSender, type EmailSender } from "../fields/EmailSenderFields";
import { EmailDomainPanel } from "../fields/EmailDomainPanel";
import { SaveButton } from "./SaveButton";

export function EmailSettingsCard({ inbox, onChange }: { inbox: ChannelInbox; onChange: (i: ChannelInbox) => void }) {
  const [sender, setSender] = useState<EmailSender>({ fromName: "", fromEmail: "", defaultSubject: inbox.metadata?.defaultSubject || "" });
  const [domain, setDomain] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    api.get(`/email-config/inbox/${inbox.id}`)
      .then(({ data: cfg }) => {
        if (!cfg) return;
        setSender((s) => ({ ...s, fromName: cfg.fromName || "", fromEmail: cfg.fromEmail || "" }));
        setDomain(cfg.domain || "");
      })
      .catch(() => {});
  }, [inbox.id]);

  // Tras verificar, el servidor activa (o desactiva) el canal: se recarga su estado.
  const refreshInbox = async () => {
    try {
      const { data } = await api.get<ChannelInbox>(`/chats/inboxes/${inbox.id}`);
      onChange(data);
      notifyChannelsChanged();
    } catch {
      /* se mantiene el estado anterior */
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveEmailSender(api, inbox, sender);
      setDomain(sender.fromEmail.split("@")[1] || "");
      setRefreshKey((k) => k + 1);
      const { data } = await api.get<ChannelInbox>(`/chats/inboxes/${inbox.id}`);
      onChange(data);
      notifyChannelsChanged();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      /* el interceptor de la app muestra el error */
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card rounded-2xl border border-orange-200 dark:border-orange-500/30 p-5 space-y-4">
      <div>
        <div className="flex items-center justify-between gap-3 mb-1">
          <h2 className="text-sm font-extrabold text-foreground tracking-tight">Remitente y dominio</h2>
          {inbox.status === "connected" ? (
            <span className="flex items-center gap-1 text-[11px] font-medium text-green-600"><CheckCircle2 className="h-3.5 w-3.5" /> Canal activo</span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] font-medium text-amber-600"><Clock className="h-3.5 w-3.5" /> Inactivo hasta verificar el dominio</span>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">Configura el correo y el dominio desde los que se envían tus mensajes.</p>
      </div>
      <EmailSenderFields value={sender} onChange={(v) => { setSender(v); setSaved(false); }} />
      <SaveButton saving={saving} saved={saved} disabled={!sender.fromEmail || !sender.fromName} onClick={save} label="Guardar configuración" />
      <EmailDomainPanel inboxId={inbox.id} domain={domain} refreshKey={refreshKey} onVerified={refreshInbox} />
    </div>
  );
}
