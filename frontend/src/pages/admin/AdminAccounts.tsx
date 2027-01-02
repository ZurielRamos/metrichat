import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Building2, ChevronLeft, ChevronRight, Clock, Coins, Eye, FlaskConical, Loader2, LogIn, MoreHorizontal, Plus, Power, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { ReasonDialog } from "@/components/admin/users/ReasonDialog";
import { CreateAccountModal } from "@/components/admin/accounts/CreateAccountModal";
import { AccountIcon } from "@/components/admin/accounts/AccountIcon";
import { useSupportEntry } from "@/components/admin/accounts/useSupportEntry";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { FilterChips, Pill, SearchInput, StatTile, btnPrimary } from "@/components/ui/module-ui";
import { canPlatform } from "@/lib/platform";
import { accounts, commercialStatus, fmtCredits, type AccountRow, type AccountSort, type AccountStatusFilter, type AccountsPage, type AccountsStats } from "@/services/accounts";
import { apiErrorText, relative } from "@/services/people";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const STATUS_VALUES: AccountStatusFilter[] = ["all", "active", "inactive", "trial", "expired", "paid", "dev"];
const SORT_VALUES: AccountSort[] = ["recent", "name", "activity", "credits", "seats"];

/**
 * Cuentas de la plataforma. Búsqueda, filtros, orden y paginación en el servidor, para que funcione
 * igual con diez o con diez mil cuentas. La página, los filtros y la búsqueda viven en la URL.
 */
export function AdminAccounts() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = canPlatform(user, "tenants.manage");
  const support = useSupportEntry();
  const [params, setParams] = useSearchParams();

  const status = (STATUS_VALUES.includes(params.get("estado") as AccountStatusFilter) ? params.get("estado") : "all") as AccountStatusFilter;
  const sort = (SORT_VALUES.includes(params.get("orden") as AccountSort) ? params.get("orden") : "recent") as AccountSort;
  const page = Math.max(1, Number(params.get("pagina")) || 1);
  const search = params.get("q") ?? "";

  const [searchInput, setSearchInput] = useState(search);
  const [stats, setStats] = useState<AccountsStats | null>(null);
  const [result, setResult] = useState<AccountsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; a: AccountRow } | null>(null);
  const [creating, setCreating] = useState(false);
  const [toggle, setToggle] = useState<AccountRow | null>(null);

  const setQuery = useCallback(
    (patch: Record<string, string | number | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === "" || v === "all" || (k === "orden" && v === "recent") || (k === "pagina" && Number(v) <= 1)) next.delete(k);
            else next.set(k, String(v));
          }
          // Cualquier cambio de filtro vuelve a la primera página.
          if (!("pagina" in patch)) next.delete("pagina");
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // La búsqueda espera a que se deje de escribir.
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput.trim() !== search) setQuery({ q: searchInput.trim() });
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search, setQuery]);

  const loadStats = useCallback(() => accounts.stats().then(setStats).catch(() => {}), []);
  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setFailed(false);
    accounts
      .list({ search, status, sort, page, limit: PAGE_SIZE })
      .then((r) => {
        if (!alive) return;
        // Si la página quedó fuera de rango (por ejemplo, tras eliminar), se va a la última.
        const last = Math.max(1, Math.ceil(r.total / PAGE_SIZE));
        if (page > last) setQuery({ pagina: last });
        else setResult(r);
      })
      .catch(() => alive && setFailed(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [search, status, sort, page, setQuery]);
  useEffect(() => load(), [load]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    document.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

  const openMenu = (e: React.MouseEvent, a: AccountRow) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 250), y: Math.min(e.clientY, window.innerHeight - 260), a });
  };

  const total = result?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const n = (v: number | undefined) => (v === undefined ? "—" : v.toLocaleString("es-CO"));

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-1 pb-2 pt-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Cuentas</h1>
            <p className="mt-1 text-sm text-muted-foreground">Las organizaciones que usan Metri.chat: su plan, su gente, sus créditos y su actividad.</p>
          </div>
          {canManage && (
            <button type="button" onClick={() => setCreating(true)} className={btnPrimary}>
              <Plus className="h-4 w-4" /> Nueva cuenta
            </button>
          )}
        </div>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: "easeOut" }} className="min-h-0 flex-1 overflow-auto py-4">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile icon={Building2} label="Cuentas" value={n(stats?.total)} hint={stats ? `${n(stats.newLast30d)} nuevas en 30 días` : undefined} />
            <StatTile icon={Sparkles} label="Con plan pagado" value={n(stats?.paid)} tone={stats?.paid ? "success" : "neutral"} />
            <StatTile icon={FlaskConical} label="En prueba" value={n(stats?.trial)} hint={stats?.expired ? `${n(stats.expired)} con la prueba vencida` : undefined} tone={stats?.expired ? "warning" : "neutral"} />
            <StatTile icon={Power} label="Inhabilitadas" value={n(stats?.inactive)} tone={stats?.inactive ? "danger" : "neutral"} />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[260px] flex-1">
              <SearchInput value={searchInput} onChange={setSearchInput} placeholder="Buscar por nombre, dirección o correo del propietario" />
            </div>
            <DropdownSelect
              className="w-52"
              aria-label="Ordenar cuentas"
              value={sort}
              onChange={(v) => setQuery({ orden: v })}
              options={[
                { value: "recent", label: "Más recientes" },
                { value: "activity", label: "Última actividad" },
                { value: "name", label: "Nombre (A-Z)" },
                { value: "credits", label: "Más créditos" },
                { value: "seats", label: "Más usuarios" },
              ]}
            />
          </div>
          <FilterChips<AccountStatusFilter>
            value={status}
            onChange={(v) => setQuery({ estado: v })}
            options={[
              { value: "all", label: "Todas" },
              { value: "active", label: "Activas" },
              { value: "paid", label: "Con plan pagado" },
              { value: "trial", label: "En prueba" },
              { value: "expired", label: "Prueba vencida" },
              { value: "inactive", label: "Inhabilitadas" },
              { value: "dev", label: "Desarrollo" },
            ]}
          />

          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            {loading && !result ? (
              <div className="flex justify-center py-14">
                <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
              </div>
            ) : failed ? (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <p className="text-sm font-bold text-foreground">No se pudieron cargar las cuentas</p>
                <button type="button" onClick={load} className="mt-3 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-200">
                  Reintentar
                </button>
              </div>
            ) : !result || result.data.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                  <Building2 className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-bold text-foreground">{search || status !== "all" ? "Ninguna cuenta coincide" : "Aún no hay cuentas"}</p>
                <p className="mt-1 text-sm text-muted-foreground">{search || status !== "all" ? "Prueba con otra búsqueda o filtro." : "Crea la primera para empezar."}</p>
              </div>
            ) : (
              <div className={cn("overflow-x-auto transition-opacity", loading && "opacity-60")}>
                <table className="w-full min-w-[960px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      <th className="px-5 py-3">Cuenta</th>
                      <th className="px-5 py-3">Propietario</th>
                      <th className="px-5 py-3">Plan</th>
                      <th className="px-5 py-3">Usuarios</th>
                      <th className="px-5 py-3 text-right">Créditos</th>
                      <th className="px-5 py-3">Última actividad</th>
                      <th className="px-5 py-3">Estado</th>
                      <th className="w-12 px-3 py-3">
                        <span className="sr-only">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.map((a) => {
                      const cs = commercialStatus(a);
                      const full = a.seatsUsed >= a.maxAgents;
                      return (
                        <tr
                          key={a.id}
                          onClick={() => navigate(`/admin/accounts/${a.id}`)}
                          onContextMenu={(e) => openMenu(e, a)}
                          className="cursor-pointer border-b border-border align-middle transition-colors last:border-0 hover:bg-muted/40"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <AccountIcon account={a} />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-foreground">{a.name}</p>
                                <p className="truncate text-xs text-muted-foreground">/{a.slug}</p>
                              </div>
                            </div>
                          </td>
                          <td className="max-w-[220px] px-5 py-3.5">
                            {a.owner ? (
                              <>
                                <p className="truncate text-sm text-foreground">{a.owner.name}</p>
                                <p className="truncate text-xs text-muted-foreground">{a.owner.email}</p>
                              </>
                            ) : (
                              <Pill tone="warning">Sin propietario</Pill>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <Pill tone={cs.tone}>{cs.label}</Pill>
                            {cs.hint && <p className="mt-1 text-[11px] text-muted-foreground">{cs.hint}</p>}
                          </td>
                          <td className="px-5 py-3.5">
                            <span className={cn("text-sm font-semibold", full ? "text-amber-700 dark:text-amber-300" : "text-foreground")}>
                              {a.seatsUsed} <span className="font-normal text-muted-foreground">de {a.maxAgents}</span>
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-foreground">{fmtCredits(a.credits)}</td>
                          <td className="px-5 py-3.5">
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Clock className="h-3.5 w-3.5" /> {relative(a.lastActivityAt)}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap gap-1">
                              <Pill tone={a.isActive ? "success" : "danger"}>{a.isActive ? "Activa" : "Inhabilitada"}</Pill>
                              {a.isDev && <Pill tone="info">Desarrollo</Pill>}
                            </div>
                          </td>
                          <td className="px-3 py-3.5">
                            <button
                              type="button"
                              aria-label={`Acciones de ${a.name}`}
                              onClick={(e) => openMenu(e, a)}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {result && total > 0 && !failed && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
                <p className="text-muted-foreground">
                  {from.toLocaleString("es-CO")}–{to.toLocaleString("es-CO")} de {total.toLocaleString("es-CO")}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Página anterior"
                    disabled={page <= 1 || loading}
                    onClick={() => setQuery({ pagina: page - 1 })}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground transition hover:bg-muted disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-3 text-xs font-semibold text-muted-foreground">
                    Página {page} de {pages}
                  </span>
                  <button
                    type="button"
                    aria-label="Página siguiente"
                    disabled={page >= pages || loading}
                    onClick={() => setQuery({ pagina: page + 1 })}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground transition hover:bg-muted disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      {menu && (
        <div
          className="fixed z-50 w-60 rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl animate-in fade-in zoom-in-95 duration-100"
          style={{ top: menu.y, left: menu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <MenuItem icon={Eye} label="Ver ficha" onClick={() => navigate(`/admin/accounts/${menu.a.id}`)} />
          {support.visible && (
            <MenuItem
              icon={LogIn}
              label="Ir a la cuenta"
              disabledReason={support.blockedReason(menu.a)}
              onClick={() => {
                setMenu(null);
                support.start(menu.a);
              }}
            />
          )}
          {canManage && (
            <>
              <MenuItem icon={Coins} label="Plan y créditos" onClick={() => navigate(`/admin/accounts/${menu.a.id}?tab=plan`)} />
              <div className="my-1.5 border-t border-border" />
              <MenuItem
                icon={Power}
                label={menu.a.isActive ? "Inhabilitar" : "Reactivar"}
                danger={menu.a.isActive}
                onClick={() => {
                  setToggle(menu.a);
                  setMenu(null);
                }}
              />
              <MenuItem icon={Trash2} label="Eliminar…" danger onClick={() => navigate(`/admin/accounts/${menu.a.id}?tab=configuracion#eliminar`)} />
            </>
          )}
        </div>
      )}

      {creating && (
        <CreateAccountModal
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            loadStats();
            if (id) navigate(`/admin/accounts/${id}`);
            else load();
          }}
        />
      )}

      <ReasonDialog
        open={toggle !== null}
        danger={!!toggle?.isActive}
        title={toggle?.isActive ? `Inhabilitar ${toggle?.name}` : `Reactivar ${toggle?.name ?? ""}`}
        description={
          toggle?.isActive
            ? "Nadie podrá entrar a la cuenta (ni su gente ni soporte) hasta que la reactives. Sus datos, canales y créditos se conservan."
            : "La gente de la cuenta podrá volver a entrar y sus canales vuelven a estar disponibles."
        }
        confirmLabel={toggle?.isActive ? "Inhabilitar" : "Reactivar"}
        placeholder="Por ejemplo: falta de pago confirmada por finanzas (factura 2026-031)"
        onClose={() => setToggle(null)}
        onConfirm={async (reason) => {
          if (!toggle) return;
          try {
            await accounts.setActive(toggle.id, !toggle.isActive, reason);
            toast.success(toggle.isActive ? "Cuenta inhabilitada" : "Cuenta reactivada");
            setToggle(null);
            load();
            loadStats();
          } catch (err) {
            toast.error(apiErrorText(err, "No se pudo cambiar el estado"));
          }
        }}
      />
      {support.dialog}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  danger,
  disabledReason,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabledReason?: string | null;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!!disabledReason}
      title={disabledReason ?? undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        danger ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10" : "text-foreground hover:bg-muted",
      )}
    >
      <Icon className={cn("h-4 w-4", danger ? "text-red-500" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1">
        {label}
        {disabledReason && <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{disabledReason}</span>}
      </span>
    </button>
  );
}
