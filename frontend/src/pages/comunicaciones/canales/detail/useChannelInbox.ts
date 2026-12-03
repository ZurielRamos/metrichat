import { useEffect, useState } from "react";
import { api } from "@/services/api";
import type { ChannelInbox } from "../types";

/** Carga el canal y permite actualizarlo tras guardar. */
export function useChannelInbox(inboxId: string) {
  const [inbox, setInbox] = useState<ChannelInbox | null>(null);
  useEffect(() => {
    let alive = true;
    setInbox(null);
    api.get<ChannelInbox>(`/chats/inboxes/${inboxId}`)
      .then(({ data }) => alive && setInbox(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [inboxId]);
  return { inbox, setInbox };
}
