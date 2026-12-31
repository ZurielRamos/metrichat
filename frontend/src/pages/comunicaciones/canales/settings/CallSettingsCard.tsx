import { useState } from "react";
import { api } from "@/services/api";
import type { ChannelInbox } from "../types";
import { CallVoiceField } from "../fields/CallVoiceField";
import { SaveButton } from "./SaveButton";

export function CallSettingsCard({ inbox, onChange }: { inbox: ChannelInbox; onChange: (i: ChannelInbox) => void }) {
  const [voice, setVoice] = useState<string>(inbox.metadata?.voice || "Mariana");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.put<ChannelInbox>(`/chats/inboxes/${inbox.id}`, { metadata: { ...inbox.metadata, voice } });
      onChange(data);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      /* el interceptor de la app muestra el error */
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-card rounded-2xl border border-purple-200 dark:border-purple-500/30 p-5">
      <h2 className="text-sm font-extrabold text-foreground mb-3 tracking-tight">Configuración de llamadas</h2>
      <CallVoiceField value={voice} onChange={(v) => { setVoice(v); setSaved(false); }} />
      <div className="mt-3">
        <SaveButton saving={saving} saved={saved} onClick={save} />
      </div>
    </div>
  );
}
