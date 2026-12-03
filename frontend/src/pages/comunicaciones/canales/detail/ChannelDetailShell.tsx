import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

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
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="px-5 border-b border-border flex items-center gap-1 shrink-0">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActive(key)}
            className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
              current?.key === key
                ? "border-brand-600 dark:border-brand-300 text-brand-700 dark:text-brand-200"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>
      {current?.content}
    </div>
  );
}

/** Contenedor desplazable de las tarjetas de ajustes. */
export function SettingsPanel({ children }: { children: ReactNode }) {
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">{children}</div>
    </div>
  );
}
