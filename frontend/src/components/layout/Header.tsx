import { useParams } from "react-router-dom";
import { LayoutDashboard, MessagesSquare, Users, Workflow, Building2, type LucideIcon } from "lucide-react";
import { Sidebar, type SidebarItem } from "./Sidebar";
import { TENANT_MODULES } from "@/config/modules";
import { TrialIndicator } from "@/components/trial/TrialIndicator";

const MODULE_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  comunicaciones: MessagesSquare,
  contactos: Users,
  companies: Building2,
  automatizaciones: Workflow,
};

/** Navegación principal del tenant (sidebar izquierdo de iconos). */
export function Header() {
  const { slug } = useParams();
  // Todas las cuentas tienen todos los módulos.
  const items: SidebarItem[] = TENANT_MODULES.map((m) => ({
    to: m.path ? `/${slug}/${m.path}` : `/${slug}`,
    label: m.label,
    icon: MODULE_ICONS[m.key] ?? LayoutDashboard,
    end: !m.path,
  }));

  return <Sidebar id="tenant" items={items} bottom={<TrialIndicator />} />;
}
