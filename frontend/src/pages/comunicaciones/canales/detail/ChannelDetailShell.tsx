import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { DetailBody, TabBar } from "@/components/ui/module-ui";

export interface DetailTab {
  key: string;
  label: string;
  icon: LucideIcon;
  content: ReactNode;
}

/** Barra de pestañas y contenido del detalle de un canal; cada canal declara las suyas. */
export function ChannelDetailShell({ tabs, initialTab }: { tabs: DetailTab[]; initialTab?: string }) {
  const [active, setActive] = useState(initialTab && tabs.some((t) => t.key === initialTab) ? initialTab : tabs[0]?.key);
  const current = tabs.find((t) => t.key === active) ?? tabs[0];
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <TabBar tabs={tabs} active={current?.key ?? ""} onChange={setActive} />
      {current?.content}
    </div>
  );
}

/** Contenedor desplazable de las tarjetas de ajustes. */
export function SettingsPanel({ children }: { children: ReactNode }) {
  return <DetailBody>{children}</DetailBody>;
}
