import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "@/services/api";
import { ConfirmModal } from "@/components/ConfirmModal";
import type { ChannelInbox } from "../types";

/** Eliminar el canal (pide escribir su nombre). */
export function DangerZoneCard({ inbox, onDeleted }: { inbox: ChannelInbox; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);

  const remove = async () => {
    await api.delete(`/chats/inboxes/${inbox.id}`);
    setOpen(false);
    onDeleted();
  };

  return (
    <div className="bg-card rounded-2xl border border-red-200 dark:border-red-500/30 p-5">
      <h2 className="text-sm font-extrabold text-red-600 dark:text-red-400 mb-1 tracking-tight">Zona de peligro</h2>
      <p className="text-[11px] text-muted-foreground mb-3">Eliminar este canal borrará todas las conversaciones asociadas.</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-semibold"
      >
        <Trash2 className="h-3 w-3" /> Eliminar canal
      </button>
      <ConfirmModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={remove}
        title="Eliminar canal"
        description={`Esta acción no se puede deshacer. Se eliminará el canal ${inbox.name} y todas sus conversaciones asociadas.`}
        confirmLabel="Eliminar canal"
        variant="danger"
        verificationText={inbox.name}
        verificationPlaceholder={`Escribe ${inbox.name}`}
      />
    </div>
  );
}
