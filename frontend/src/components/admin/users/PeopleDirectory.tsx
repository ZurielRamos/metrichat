import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, ChevronLeft, ChevronRight, Clock, Loader2, Mail, UserCheck, UserPlus, Users } from "lucide-react";
import { api } from "@/services/api";
import { people, relative, type PeopleFilters, type PeoplePage, type PeopleStats } from "@/services/people";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { FilterChips, Pill, SearchInput, StatTile } from "@/components/ui/module-ui";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

/**
 * Directorio de personas (usuarios de cuentas). Búsqueda, filtros y paginación en el servidor para
 * que funcione igual con cien o con cien mil personas. Cada cuenta gestiona a su gente; aquí se
 * consulta y, desde la ficha, se hacen acciones de soporte.
 */
export function PeopleDirectory() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<PeopleStats | null>(null);
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [filters, setFilters] = useState<PeopleFilters>({ status: "all", sort: "recent", page: 1, limit: PAGE_SIZE });
  const [result, setResult] = useState<PeoplePage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    people.stats().then(setStats).catch(() => {});
    api.get<{ id: string; name: string }[]>("/tenants").then(({ data }) => setTenants(data)).catch(() => {});
  }, []);

  // La búsqueda espera a que se deje de escribir para no pedir una página por tecla.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.search === searchInput ? f : { ...f, search: searchInput, page: 1 })), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    people
      .list(filters)
      .then((r) => alive && setResult(r))
      .catch(() => alive && setResult({ data: [], total: 0, page: 1, limit: PAGE_SIZE }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [filters]);

  const set = (patch: Partial<PeopleFilters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const total = result?.total ?? 0;
  const page = result?.page ?? 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile icon={Users} label="Personas" value={stats ? stats.total.toLocaleString("es-CO") : "—"} hint={stats ? `${stats.newLast30d.toLocaleString("es-CO")} nuevas en 30 días` : undefined} />
        <StatTile icon={UserCheck} label="Entraron en 30 días" value={stats ? stats.activeLast30d.toLocaleString("es-CO") : "—"} />
        <StatTile icon={Mail} label="Con acceso pendiente" value={stats ? stats.pending.toLocaleString("es-CO") : "—"} hint="Invitación sin aceptar o sin contraseña" tone={stats?.pending ? "warning" : "neutral"} />
        <StatTile icon={UserPlus} label="Inhabilitadas" value={stats ? stats.inactive.toLocaleString("es-CO") : "—"} tone={stats?.inactive ? "danger" : "neutral"} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[240px] flex-1">
          <SearchInput value={searchInput} onChange={setSearchInput} placeholder="Buscar por nombre, correo o cuenta" />
        </div>
        <DropdownSelect
          className="w-56"
          value={filters.tenantId ?? ""}
          onChange={(v) => set({ tenantId: v || undefined })}
          options={[{ value: "", label: "Todas las cuentas" }, ...tenants.map((t) => ({ value: t.id, label: t.name }))]}
        />
        <DropdownSelect
          className="w-48"
          value={filters.sort ?? "recent"}
          onChange={(v) => set({ sort: v as PeopleFilters["sort"] })}
          options={[
            { value: "recent", label: "Más recientes" },
            { value: "lastLogin", label: "Último ingreso" },
            { value: "name", label: "Nombre (A-Z)" },
          ]}
        />
      </div>
      <FilterChips<NonNullable<PeopleFilters["status"]>>
        value={filters.status ?? "all"}
        onChange={(v) => set({ status: v })}
        options={[
          { value: "all", label: "Todas" },
          { value: "active", label: "Activas" },
          { value: "pending", label: "Acceso pendiente" },
          { value: "inactive", label: "Inhabilitadas" },
        ]}
      />

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        {loading && !result ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
          </div>
        ) : !result || result.data.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
              <Users className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-bold text-foreground">Ninguna persona coincide</p>
            <p className="mt-1 text-sm text-muted-foreground">Prueba con otra búsqueda o filtro.</p>
          </div>
        ) : (
          <div className={cn("overflow-x-auto transition-opacity", loading && "opacity-60")}>
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3">Persona</th>
                  <th className="px-5 py-3">Cuentas</th>
                  <th className="px-5 py-3">Último ingreso</th>
                  <th className="px-5 py-3">Estado</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => navigate(`/admin/users/${p.id}`)}
                    className="cursor-pointer border-b border-border align-top transition-colors last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100", !p.isActive && "opacity-50")}>
                          {p.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{p.name}</p>
                          <p className="truncate text-xs text-muted-foreground">{p.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {p.memberships.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Sin cuentas</span>
                      ) : (
                        <div className="flex max-w-md flex-wrap gap-1">
                          {p.memberships.slice(0, 3).map((m) => (
                            <Pill key={m.tenantId} tone={m.status === "pending" ? "warning" : "neutral"} icon={Building2}>
                              {m.tenantName} · {tenantRoleLabel(m.role)}
                              {m.status === "pending" && " · pendiente"}
                            </Pill>
                          ))}
                          {p.memberships.length > 3 && <Pill>+{p.memberships.length - 3} más</Pill>}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" /> {relative(p.lastLoginAt)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <Pill tone={p.isActive ? "success" : "danger"}>{p.isActive ? "Activa" : "Inhabilitada"}</Pill>
                        {p.needsPasswordSetup && <Pill tone="warning">Sin contraseña</Pill>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm">
            <p className="text-muted-foreground">
              {from.toLocaleString("es-CO")}–{to.toLocaleString("es-CO")} de {total.toLocaleString("es-CO")}
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Página anterior"
                disabled={page <= 1 || loading}
                onClick={() => set({ page: page - 1 })}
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
                onClick={() => set({ page: page + 1 })}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground transition hover:bg-muted disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Las personas las gestiona cada cuenta (invitaciones, roles y cupo del plan). Abre una persona para ver su ficha y las acciones de soporte.
      </p>
    </div>
  );
}
