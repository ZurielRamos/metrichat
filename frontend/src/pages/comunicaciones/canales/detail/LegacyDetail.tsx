import { useNavigate } from "react-router-dom";
import { Activity, Clock, Mail as MailIcon, MessageSquare, Settings2, Users, Zap } from "lucide-react";
import { InboxSettingsContent } from "@/components/InboxSettingsContent";
import { WhatsAppTemplatesManager } from "@/components/WhatsAppTemplatesManager";
import { EmailTemplatesManager } from "@/components/EmailTemplatesManager";
import { SendPulseBridgeTab } from "../../SendPulseBridgeTab";
import type { DetailProps } from "../types";
import { CollaboratorsTab } from "../tabs/CollaboratorsTab";
import { ScheduleTab } from "../tabs/ScheduleTab";
import { WhatsAppStatusTab } from "../tabs/WhatsAppStatusTab";
import { ChannelDetailShell, type DetailTab } from "./ChannelDetailShell";

/**
 * Detalle de los canales que aún no tienen vista propia (WhatsApp, Messenger,
 * Instagram, Chat, Formulario, Chat Genérico): ajustes con ramas por canal.
 */
export function LegacyDetail({ inboxId, slug, tenantId, channel }: DetailProps & { channel: string }) {
  const navigate = useNavigate();
  const tabs: DetailTab[] = [
    ...(channel === "whatsapp" ? [{ key: "estado", label: "Estado", icon: Activity, content: <WhatsAppStatusTab inboxId={inboxId} /> }] : []),
    {
      key: "ajustes",
      label: "Ajustes",
      icon: Settings2,
      content: <InboxSettingsContent inboxId={inboxId} onDeleted={() => navigate(`/${slug}/comunicaciones/canales`, { replace: true })} />,
    },
    { key: "colaboradores", label: "Colaboradores", icon: Users, content: <CollaboratorsTab inboxId={inboxId} /> },
    { key: "horarios", label: "Horarios", icon: Clock, content: <ScheduleTab inboxId={inboxId} /> },
    ...(channel === "whatsapp" ? [{ key: "plantillas", label: "Plantillas", icon: MessageSquare, content: <WhatsAppTemplatesManager inboxId={inboxId} /> }] : []),
    ...(channel === "email" ? [{ key: "plantillas", label: "Plantillas", icon: MailIcon, content: <EmailTemplatesManager inboxId={inboxId} tenantId={tenantId} /> }] : []),
    ...(channel === "whatsapp" ? [{ key: "puente", label: "Puente", icon: Zap, content: <SendPulseBridgeTab inboxId={inboxId} tenantId={tenantId} /> }] : []),
  ];
  return <ChannelDetailShell tabs={tabs} initialTab={channel === "whatsapp" ? "estado" : "ajustes"} />;
}
