import { LayoutDashboard, Building2, Users, Settings, Landmark } from "lucide-react";
import { Sidebar, type SidebarItem } from "./Sidebar";
import { useAuth } from "@/context/AuthContext";
import { canPlatform, type PlatformPermission } from "@/lib/platform";

type AdminItem = SidebarItem & { permission: PlatformPermission };

const items: AdminItem[] = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true, permission: "tenants.manage" },
  { to: "/admin/accounts", label: "Cuentas", icon: Building2, permission: "tenants.read" },
  { to: "/admin/users", label: "Usuarios", icon: Users, permission: "platform.roles.manage" },
  { to: "/admin/finance", label: "Contabilidad", icon: Landmark, permission: "finance.read" },
  { to: "/admin/settings", label: "Configuración", icon: Settings, permission: "settings.manage" },
];

/** Navegación del panel admin (sidebar izquierdo de iconos), según los permisos de plataforma. */
export function AdminHeader() {
  const { user } = useAuth();
  const visible = items.filter((item) => canPlatform(user, item.permission));
  return <Sidebar id="admin" items={visible} showNotifications={false} />;
}
