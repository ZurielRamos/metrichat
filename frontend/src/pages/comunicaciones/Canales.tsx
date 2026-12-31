import { useEffect, useState } from "react";
import { useParams, useNavigate, Outlet } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Phone, MessageSquare, Mail, MessageCircle, Camera, Wifi, WifiOff, Smartphone } from "lucide-react";
import { WhatsAppIcon, FormIcon, MessengerIcon } from "@/components/ChannelIcons";
import { api } from "@/services/api";
import { channelByKey } from "./canales/registry";
import { onChannelsChanged } from "./canales/channelEvents";
import { AddButton, ItemIcon, ListEmpty, ListItem, ListPanel } from "@/components/ui/module-ui";

interface Inbox {
  id: string;
  name: string;
  channel: string;
  status: string;
  channelName: string | null;
  createdAt: string;
}

const CHANNEL_ICONS: Record<string, { icon: any; color: string; bg: string }> = {
  whatsapp: { icon: WhatsAppIcon, color: "text-green-600", bg: "bg-green-50 dark:bg-green-500/15" },
  messenger: { icon: MessengerIcon, color: "text-blue-600", bg: "bg-blue-50 dark:bg-blue-500/15" },
  instagram: { icon: Camera, color: "text-pink-600", bg: "bg-pink-50 dark:bg-pink-500/15" },
  sms: { icon: Smartphone, color: "text-sky-600", bg: "bg-sky-50 dark:bg-sky-500/15" },
  llamada: { icon: Phone, color: "text-purple-600", bg: "bg-purple-50 dark:bg-purple-500/15" },
  email: { icon: Mail, color: "text-orange-600", bg: "bg-orange-50 dark:bg-orange-500/15" },
  form: { icon: FormIcon, color: "text-violet-600", bg: "bg-violet-50 dark:bg-violet-500/15" },
  chat: { icon: MessageCircle, color: "text-accent-600", bg: "bg-accent-50 dark:bg-accent-500/15" },
};

export function Canales() {
  const { slug, inboxId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";

  const [inboxes, setInboxes] = useState<Inbox[]>([]);

  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => onChannelsChanged(() => setReloadKey((k) => k + 1)), []);
  useEffect(() => {
    if (!tenantId) return;
    api.get<Inbox[]>("/chats/inboxes", { params: { tenantId } })
      .then(({ data }) => setInboxes(data))
      .catch(() => {});
  }, [tenantId, inboxId, reloadKey]);

  return (
    <div className="flex flex-1 overflow-hidden">
      <ListPanel title="Canales" count={inboxes.length} action={<AddButton label="Nuevo canal" onClick={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)} />}>
        {inboxes.length === 0 ? (
          <ListEmpty
            icon={MessageSquare}
            title="Sin canales"
            hint="Conecta WhatsApp, email, SMS u otro canal para empezar."
            action={<button type="button" onClick={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)} className="text-sm font-bold text-brand-700 hover:underline dark:text-brand-200">Crear canal</button>}
          />
        ) : (
          inboxes.map((inbox) => {
            const def = channelByKey(inbox.channel);
            const info = def ? { icon: def.Icon, color: def.color, bg: def.bg } : CHANNEL_ICONS[inbox.channel] || { icon: MessageSquare, color: "text-muted-foreground", bg: "bg-muted" };
            const connected = inbox.status === "connected";
            return (
              <ListItem
                key={inbox.id}
                active={inboxId === inbox.id}
                onClick={() => navigate(`/${slug}/comunicaciones/canales/${inbox.id}`)}
                leading={<ItemIcon icon={info.icon} className={`${info.bg} dark:bg-white/5`} iconClassName={info.color} />}
                title={inbox.name}
                subtitle={inbox.channelName || def?.label || inbox.channel}
                trailing={
                  <span
                    title={connected ? "Conectado" : "Sin conexión"}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${connected ? "bg-green-50 text-green-600 dark:bg-green-500/15" : "bg-muted text-muted-foreground/60"}`}
                  >
                    {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  </span>
                }
              />
            );
          })
        )}
      </ListPanel>
      {/* Detalle: lo dibuja la ruta hija */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}
