import { Link, useLocation } from "react-router-dom";
import { useBranding } from "@/context/BrandingContext";
import logo from "@/assets/logo-metrichat.svg";
import { LEGAL_INFO } from "./legalInfo";

export const LEGAL_LINKS = [
  { to: "/privacy", label: "Política de Privacidad" },
  { to: "/terms", label: "Condiciones del Servicio" },
  { to: "/data-deletion", label: "Eliminación de Datos" },
];

export function LegalLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const branding = useBranding();

  return (
    <div className="min-h-screen flex flex-col bg-muted">
      {/* Header */}
      <header className="bg-card border-b border-border sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" aria-label={branding.name}>
              <img src={logo} alt={branding.name} className="h-7" />
            </Link>
            <nav className="hidden sm:flex items-center gap-1">
              {LEGAL_LINKS.map((link) => {
                const active = location.pathname === link.to;
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
                      active
                        ? "bg-[#454898]/10 text-[#454898] font-medium"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 py-10 px-4">
        <div className="max-w-3xl mx-auto">
          {/* Navegación en móvil */}
          <nav className="sm:hidden flex flex-wrap gap-2 mb-6">
            {LEGAL_LINKS.map((link) => {
              const active = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`px-3 py-1.5 rounded-full text-xs border ${
                    active
                      ? "bg-[#454898] text-white border-[#454898]"
                      : "bg-card text-muted-foreground border-border"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          {children}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-card border-t border-border py-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img src={logo} alt={branding.name} className="h-5 opacity-70" />
              <span className="text-xs text-muted-foreground">
                © {new Date().getFullYear()} {branding.name}. Todos los derechos reservados.
              </span>
            </div>
            <div className="flex items-center gap-4">
              {LEGAL_LINKS.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="text-xs text-muted-foreground hover:text-[#454898] transition-colors"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-border text-center">
            <p className="text-[11px] text-muted-foreground">
              {branding.name} es una plataforma de comunicaciones empresariales desarrollada por {LEGAL_INFO.company}.
              Para consultas: {LEGAL_INFO.email}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Contenedor de un documento legal: tarjeta con título y subtítulo. */
export function LegalDocument({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <article className="bg-card rounded-2xl shadow-sm border border-border overflow-hidden">
      <div className="h-1.5 bg-gradient-to-r from-[#454898] to-[#7c83e6]" />
      <div className="p-8 md:p-12">
        <header className="mb-8 pb-6 border-b border-border">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground mt-2">{subtitle}</p>
        </header>
        <div className="[&_h2]:text-lg [&_h2]:text-foreground [&_a]:text-[#454898] [&_ul>li::marker]:text-[#454898]">
          {children}
        </div>
      </div>
    </article>
  );
}

