import { useState, useRef, useEffect } from "react";
import { hasPlatformAccess } from "@/lib/platform";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Check, Search } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBranding } from "@/context/BrandingContext";
import iconWhite from "@/assets/icono-metrichat-white.svg";

/** Isotipo de la marca: morado en modo claro, blanco en modo oscuro. */
function BrandIcon() {
  const branding = useBranding();
  return (
    <>
      <img src={branding.iconUrl} alt={branding.name} className="h-8 w-8 object-contain dark:hidden" />
      <img src={iconWhite} alt={branding.name} className="hidden h-8 w-8 object-contain dark:block" />
    </>
  );
}

export function TenantSelector({ compact = false }: { compact?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { user } = useAuth();
  const branding = useBranding();
  const iconSvg = branding.iconUrl;
  const { slug } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);

  const tenants = user?.tenantRoles ?? [];
  const isOnAdmin = location.pathname.startsWith("/admin");
  const currentTenant = tenants.find((tr) => tr.tenant.slug === slug);

  // Count total options (tenants + super admin if applicable)
  const totalOptions = tenants.length + (hasPlatformAccess(user) ? 1 : 0);
  const hasMultipleOptions = totalOptions > 1;

  const normalizedQuery = query.trim().toLowerCase();
  const filteredTenants = normalizedQuery
    ? tenants.filter((tr) => tr.tenant.name.toLowerCase().includes(normalizedQuery))
    : tenants;
  const adminLabel = `${branding.name} Admin`;
  const showAdmin =
    hasPlatformAccess(user) &&
    (!normalizedQuery || adminLabel.toLowerCase().includes(normalizedQuery));

  // Reset search when closing
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  // Close on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  function handleSelect(tenantSlug: string) {
    setOpen(false);
    navigate(`/${tenantSlug}`, { replace: true });
  }

  function handleSelectAdmin() {
    setOpen(false);
    navigate("/admin", { replace: true });
  }

  // Determine what to show as the current selection
  const currentLabel = isOnAdmin ? `${branding.name} Admin` : currentTenant?.tenant.name ?? branding.name;
  const currentIcon = isOnAdmin
    ? null
    : currentTenant?.tenant.iconPath
      ? currentTenant.tenant.iconPath.startsWith('http')
        ? currentTenant.tenant.iconPath
        : `/${currentTenant.tenant.iconPath}`
      : null;

  // If only one option and not super admin, just show static
  if (!hasMultipleOptions) {
    return (
      <div className="shrink-0 flex items-center gap-3" title={currentLabel}>
        {currentIcon ? (
          <img src={currentIcon} alt={currentLabel} className="h-8 w-8 rounded-lg object-cover" />
        ) : (
          <BrandIcon />
        )}
        {!compact && <span className="text-sm font-medium text-foreground">{currentLabel}</span>}
      </div>
    );
  }

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        onClick={() => setOpen(!open)}
        title={currentLabel}
        aria-label={currentLabel}
        className="flex items-center gap-2.5 hover:opacity-80 transition-opacity cursor-pointer"
      >
        {isOnAdmin ? (
          <BrandIcon />
        ) : currentIcon ? (
          <img src={currentIcon} alt={currentLabel} className="h-8 w-8 rounded-lg object-cover" />
        ) : (
          <BrandIcon />
        )}
        {!compact && <span className="text-sm font-medium text-foreground">{currentLabel}</span>}
        {!compact && (
          <ChevronDown
            className={`h-4 w-4 text-brand-300 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -4 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="absolute left-full top-0 ml-2 w-72 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-2 z-50 origin-top-left"
          >
            <div className="px-4 py-2 border-b border-border">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Cuentas
              </p>
            </div>
            <div className="px-3 py-2 border-b border-border">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  autoFocus
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setOpen(false);
                  }}
                  placeholder="Buscar cuenta..."
                  className="w-full h-8 pl-8 pr-2 rounded-md bg-muted text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-accent-500"
                />
              </div>
            </div>
            <div className="py-1 max-h-64 overflow-y-auto">
              {!showAdmin && filteredTenants.length === 0 && (
                <p className="px-4 py-3 text-sm text-muted-foreground text-center">
                  Sin resultados
                </p>
              )}
              {/* Super Admin option */}
              {showAdmin && (
                <button
                  onClick={handleSelectAdmin}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted transition-colors rounded-xl"
                >
                  <img src={iconSvg} alt={`${branding.name} Admin`} className="h-8 w-8 object-contain" />
                  <div className="flex-1 text-left">
                    <p className="text-sm font-medium text-foreground">{branding.name} Admin</p>
                    <p className="text-xs text-muted-foreground">Panel de administración</p>
                  </div>
                  {isOnAdmin && <Check className="h-4 w-4 text-accent-500" />}
                </button>
              )}

              {/* Tenant options */}
              {filteredTenants.map((tr) => (
                <button
                  key={tr.tenantId}
                  onClick={() => handleSelect(tr.tenant.slug)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted transition-colors rounded-xl"
                >
                  {tr.tenant.iconPath ? (
                    <img
                      src={tr.tenant.iconPath.startsWith('http') ? tr.tenant.iconPath : `/${tr.tenant.iconPath}`}
                      alt={tr.tenant.name}
                      className="h-8 w-8 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="h-8 w-8 rounded-lg bg-brand-100 dark:bg-brand-700 flex items-center justify-center text-xs font-bold text-brand-700 dark:text-brand-100">
                      {tr.tenant.name.charAt(0)}
                    </div>
                  )}
                  <div className="flex-1 text-left">
                    <p className="text-sm font-medium text-foreground">{tr.tenant.name}</p>
                    <p className="text-xs text-muted-foreground">{tenantRoleLabel(tr.role)}</p>
                  </div>
                  {tr.tenant.slug === slug && !isOnAdmin && (
                    <Check className="h-4 w-4 text-accent-500" />
                  )}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
