import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { channelByKey } from "./canales/registry";
import { LegacyDetail } from "./canales/detail/LegacyDetail";

/** Detalle de un canal: delega en la vista propia de su tipo (ver `canales/registry`). */
export function CanalDetail() {
  const { slug = "", inboxId } = useParams();
  const { user } = useAuth();
  const tenantId = user?.tenantRoles.find((tr) => tr.tenant.slug === slug)?.tenantId ?? "";
  const [channel, setChannel] = useState<string | null>(null);

  useEffect(() => {
    if (!inboxId) return;
    setChannel(null);
    api.get(`/chats/inboxes/${inboxId}`).then(({ data }) => setChannel(data.channel)).catch(() => {});
  }, [inboxId]);

  if (!inboxId) return null;
  if (!channel) {
    return <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }

  const Detail = channelByKey(channel)?.Detail;
  if (Detail) return <Detail key={inboxId} inboxId={inboxId} slug={slug} tenantId={tenantId} />;
  return <LegacyDetail key={inboxId} inboxId={inboxId} slug={slug} tenantId={tenantId} channel={channel} />;
}
