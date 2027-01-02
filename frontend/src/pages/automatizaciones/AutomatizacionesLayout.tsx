import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { KeyRound, ListChecks, Workflow } from "lucide-react";

const navItems = [
  { key: "flujos", path: "", icon: <Workflow className="h-4.5 w-4.5" />, label: "Automatizaciones" },
  { key: "ejecuciones", path: "ejecuciones", icon: <ListChecks className="h-4.5 w-4.5" />, label: "Ejecuciones" },
  { key: "conexiones", path: "conexiones", icon: <KeyRound className="h-4.5 w-4.5" />, label: "Conexiones" },
];

export function AutomatizacionesLayout() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const activeView = location.pathname.includes("/ejecuciones")
    ? "ejecuciones"
    : location.pathname.includes("/conexiones")
      ? "conexiones"
      : "flujos";

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex-1 flex overflow-hidden rounded-3xl border border-border bg-card shadow-sm min-w-0">
        <nav aria-label="Secciones de automatizaciones" className="w-16 border-r border-border flex flex-col items-center py-4 gap-1.5 shrink-0 bg-muted/30">
          {navItems.map((item) => (
            <div key={item.key} className="relative group/tip">
              <button
                type="button"
                aria-label={item.label}
                aria-current={activeView === item.key ? "page" : undefined}
                onClick={() => navigate(`/${slug}/automatizaciones${item.path ? `/${item.path}` : ""}`)}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  activeView === item.key
                    ? "bg-brand-600 text-white shadow-md shadow-brand-600/25"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item.icon}
              </button>
              <span className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[11px] font-semibold whitespace-nowrap shadow-lg opacity-0 group-hover/tip:opacity-100 pointer-events-none transition-opacity duration-150 z-50">
                {item.label}
              </span>
            </div>
          ))}
        </nav>
        <Outlet />
      </div>
    </div>
  );
}
