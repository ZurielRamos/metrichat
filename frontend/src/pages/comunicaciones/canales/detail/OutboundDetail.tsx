import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Settings2, Users } from "lucide-react";
import { AutomationsSection } from "@/components/AutomationsSection";
import type { ChannelInbox, DetailProps } from "../types";
import { CollaboratorsTab } from "../tabs/CollaboratorsTab";
import { DangerZoneCard } from "../settings/DangerZoneCard";
import { GeneralCard } from "../settings/GeneralCard";
import { ChannelDetailShell, SettingsPanel } from "./ChannelDetailShell";
import { useChannelInbox } from "./useChannelInbox";

/**
 * Detalle de un canal de salida (SMS, llamadas, email): ajustes propios del canal,
 * y colaboradores. `config` es la tarjeta de configuración propia del canal, si la tiene.
 */
export function OutboundDetail({ inboxId, slug, config }: DetailProps & { config?: (inbox: ChannelInbox, onChange: (i: ChannelInbox) => void) => ReactNode }) {
  const navigate = useNavigate();
  const { inbox, setInbox } = useChannelInbox(inboxId);

  if (!inbox) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <ChannelDetailShell
      tabs={[
        {
          key: "ajustes",
          label: "Ajustes",
          icon: Settings2,
          content: (
            <SettingsPanel>
              <GeneralCard key={inbox.name} inbox={inbox} onChange={setInbox} />
              <AutomationsSection inboxId={inbox.id} tenantId={inbox.tenantId} />
              {config?.(inbox, setInbox)}
              <DangerZoneCard inbox={inbox} onDeleted={() => navigate(`/${slug}/comunicaciones/canales`, { replace: true })} />
            </SettingsPanel>
          ),
        },
        { key: "colaboradores", label: "Colaboradores", icon: Users, content: <CollaboratorsTab inboxId={inboxId} /> },
      ]}
    />
  );
}
