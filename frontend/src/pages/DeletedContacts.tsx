import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, RotateCcw, Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { api } from "@/services/api";
import type { ClientRecord } from "@/services/api";
import { btnPrimary, btnSecondary, Pill, SearchInput } from "@/components/ui/module-ui";
import { formatContactPhone } from "@/lib/phone";

export function DeletedContacts() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const limit = 25;

  const loadDeleted = () => {
    if (!tenantId) return;
    setLoading(true);
    api.get("/records/deleted", { params: { tenantId, page, limit, search: search.trim() || undefined } })
      .then(({ data }) => { setClients(data.data); setTotal(data.total); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadDeleted(); }, [tenantId, page]);
  useEffect(() => { setPage(1); loadDeleted(); }, [search]);

  async function handleRestore(ids: string[]) {
    await api.post("/records/bulk/restore", { ids });
    toast.success(`${ids.length} contacto${ids.length > 1 ? "s" : ""} restaurado${ids.length > 1 ? "s" : ""}`);
    setSelectedIds(new Set());
    loadDeleted();
  }

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <button
          onClick={() => navigate(`/${slug}/clients`)}
          className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Contactos
        </button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Contactos eliminados</h1>
            <p className="mt-1 text-sm text-muted-foreground">{total.toLocaleString()} contactos archivados · Puedes restaurarlos para que vuelvan a ser visibles</p>
          </div>
          {selectedIds.size > 0 && (
            <button onClick={() => handleRestore([...selectedIds])} className={btnPrimary}>
              <RotateCcw className="h-4 w-4" />
              Restaurar ({selectedIds.size})
            </button>
          )}
        </div>
      </div>
      {/* Content */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pt-2 px-0">
        {/* Search bar */}
        <div className="px-1 pb-3 shrink-0">
          <div className="max-w-xs">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar en eliminados..." />
          </div>
        </div>
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : total === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Trash2 className="h-6 w-6" />
              </span>
              <p className="text-sm font-bold text-foreground">{search ? "Sin resultados" : "No hay contactos eliminados"}</p>
              <button onClick={() => navigate(`/${slug}/clients`)} className={`${btnSecondary} mt-3`}>
                Volver a contactos
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col bg-card rounded-3xl border border-border shadow-sm overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-card border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <th className="px-5 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={selectedIds.size === clients.length && clients.length > 0}
                        onChange={(e) => setSelectedIds(e.target.checked ? new Set(clients.map((c) => c.id)) : new Set())}
                        className="h-3.5 w-3.5 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                      />
                    </th>
                    <th className="px-5 py-3 text-left font-bold">Nombre</th>
                    <th className="px-5 py-3 text-left font-bold">Email</th>
                    <th className="px-5 py-3 text-left font-bold">Teléfono</th>
                    <th className="px-5 py-3 text-left font-bold">Estado</th>
                    <th className="px-5 py-3 text-left font-bold">Eliminado</th>
                    <th className="px-5 py-3 w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((client) => {
                    const name = [client.firstName, client.lastName].filter(Boolean).join(" ") || "Sin nombre";
                    return (
                      <tr key={client.id} className="border-b border-border hover:bg-muted">
                        <td className="px-5 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(client.id)}
                            onChange={() => setSelectedIds((prev) => { const next = new Set(prev); next.has(client.id) ? next.delete(client.id) : next.add(client.id); return next; })}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                          />
                        </td>
                        <td className="px-5 py-3 text-foreground">{name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{client.email || "—"}</td>
                        <td className="px-5 py-3 text-muted-foreground">{formatContactPhone(client) || "—"}</td>
                        <td className="px-5 py-3">
                          <Pill className="capitalize">{client.status || "—"}</Pill>
                        </td>
                        <td className="px-5 py-3 text-xs text-muted-foreground">
                          {client.deletedAt ? new Date(client.deletedAt).toLocaleString("es-CO") : "—"}
                        </td>
                        <td className="px-5 py-3">
                          <button
                            onClick={() => handleRestore([client.id])}
                            className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400 transition-colors"
                            title="Restaurar"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="shrink-0 flex items-center justify-between px-5 py-3 border-t border-border">
                <p className="text-sm text-muted-foreground">{total.toLocaleString()} eliminados · Página {page} de {totalPages}</p>
                <div className="flex gap-2">
                  <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className={btnSecondary}>Anterior</button>
                  <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={btnSecondary}>Siguiente</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
