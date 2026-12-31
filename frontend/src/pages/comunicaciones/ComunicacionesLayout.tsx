import { Outlet, useParams, useNavigate, useLocation } from "react-router-dom";
import { MessageSquare, Settings2, Megaphone, Radio, FileText, Workflow } from "lucide-react";

export function ComunicacionesLayout() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const activeView = (() => {
    const path = location.pathname;
    if (path.includes("/etiquetas")) return "etiquetas";
    if (path.includes("/campanas")) return "campanas";
    if (path.endsWith("/canales/administrar")) return "administrar";
    if (path.includes("/canales")) return "canales";
    if (path.includes("/plantillas")) return "plantillas";
    if (path.includes("/flujos")) return "flujos";
    return "conversaciones";
  })();

  const navItems = [
    { key: "conversaciones", path: "conversaciones", icon: <MessageSquare className="h-4.5 w-4.5" />, label: "Conversaciones" },
    {
      key: "etiquetas",
      path: "etiquetas",
      icon: (
        <svg className="h-4.5 w-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
      ),
      label: "Etiquetas",
    },
    { key: "canales", path: "canales", icon: <Radio className="h-4.5 w-4.5" />, label: "Canales" },
    { key: "campanas", path: "campanas", icon: <Megaphone className="h-4.5 w-4.5" />, label: "Campañas" },
    { key: "plantillas", path: "plantillas", icon: <FileText className="h-4.5 w-4.5" />, label: "Plantillas" },
    { key: "flujos", path: "flujos", icon: <Workflow className="h-4.5 w-4.5" />, label: "Flujos" },
  ];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Main layout */}
      <div className="flex-1 flex overflow-hidden rounded-3xl border border-border bg-card shadow-sm min-w-0">
        {/* Icon sidebar */}
        <div className="w-16 border-r border-border flex flex-col items-center py-4 gap-1.5 shrink-0 bg-muted/30">
          {navItems.map((item) => (
            <div key={item.key} className="relative group/tip">
              <button
                onClick={() => navigate(`/${slug}/comunicaciones/${item.path}`)}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${activeView === item.key ? "bg-brand-600 text-white shadow-md shadow-brand-600/25" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                {item.icon}
              </button>
              <span className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[11px] font-semibold whitespace-nowrap shadow-lg opacity-0 group-hover/tip:opacity-100 pointer-events-none transition-opacity duration-150 z-50">
                {item.label}
              </span>
            </div>
          ))}
          {/* Administración de canales (antes en el engranaje del header) */}
          <div className="relative group/tip mt-auto">
            <button
              onClick={() => navigate(`/${slug}/comunicaciones/canales/administrar`)}
              className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${activeView === "administrar" ? "bg-brand-600 text-white shadow-md shadow-brand-600/25" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              <Settings2 className="h-4.5 w-4.5" />
            </button>
            <span className="absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2.5 py-1 rounded-lg bg-foreground text-background text-[11px] font-semibold whitespace-nowrap shadow-lg opacity-0 group-hover/tip:opacity-100 pointer-events-none transition-opacity duration-150 z-50">
              Administrar canales
            </span>
          </div>
        </div>

        {/* Content area — child routes render here */}
        <Outlet />
      </div>
    </div>
  );
}
