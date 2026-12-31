import { useState } from "react";
import { api } from "@/services/api";
import { inputClass } from "@/components/form-ui";
import type { ChannelInbox } from "../types";
import { SaveButton } from "./SaveButton";

/** Nombre del canal. */
export function GeneralCard({ inbox, onChange }: { inbox: ChannelInbox; onChange: (i: ChannelInbox) => void }) {
  const [name, setName] = useState(inbox.name);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.put<ChannelInbox>(`/chats/inboxes/${inbox.id}`, { name: name.trim() });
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
    <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
      <h2 className="text-sm font-extrabold text-foreground mb-3 tracking-tight">Información general</h2>
      <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre</label>
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      <div className="mt-3">
        <SaveButton saving={saving} saved={saved} disabled={!name.trim() || name.trim() === inbox.name} onClick={save} />
      </div>
    </div>
  );
}
