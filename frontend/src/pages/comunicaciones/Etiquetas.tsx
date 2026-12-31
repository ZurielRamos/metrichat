import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Tag, Settings2, Plus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import axios from "axios";
import { ListEmpty, Pill, btnPrimary } from "@/components/ui/module-ui";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

interface Label {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  color: string;
  showInSidebar: boolean;
}

export function Etiquetas() {
  const { slug } = useParams();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";

  const [labels, setLabels] = useState<Label[]>([]);
  const [showNewLabel, setShowNewLabel] = useState(false);
  const [editingLabel, setEditingLabel] = useState<{ id: string; label: string; slug: string; description: string; color: string; showInSidebar: boolean } | null>(null);
  const [newLabel, setNewLabel] = useState({ label: "", slug: "", description: "", color: "#6b7280", showInSidebar: false });

  const loadLabels = () => {
    if (!tenantId) return;
    api.get("/chats/labels", { params: { tenantId } }).then(({ data }) => setLabels(data)).catch(() => {});
  };

  useEffect(() => {
    loadLabels();
  }, [tenantId]);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-4 border-b border-border px-6 pt-5 pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-foreground">
            Etiquetas
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">{labels.length}</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Clasifica las conversaciones y fíltralas desde la bandeja.</p>
        </div>
        <button type="button" onClick={() => setShowNewLabel(true)} className={btnPrimary}>
          <Plus className="h-4 w-4" /> Nueva etiqueta
        </button>
      </div>

      {showNewLabel && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <div className="absolute inset-0 bg-brand-900/60 backdrop-blur-sm" onClick={() => setShowNewLabel(false)} />
          <div className="relative bg-card text-card-foreground rounded-3xl shadow-2xl w-full max-w-sm mx-4 p-6 border border-border">
            <h3 className="text-lg font-extrabold text-foreground mb-1 tracking-tight">Nueva etiqueta</h3>
            <p className="text-xs text-muted-foreground mb-5">Crea una etiqueta para clasificar conversaciones</p>
            <div className="space-y-4">
              <div className="relative">
                <input
                  type="text"
                  value={newLabel.label}
                  onChange={(e) => setNewLabel({ ...newLabel, label: e.target.value, slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") })}
                  placeholder=" "
                  className="peer w-full px-4 pt-5 pb-2 border border-border bg-background text-foreground rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all"
                />
                <label className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground transition-all duration-200 pointer-events-none peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:text-brand-600 peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px]">
                  Nombre
                </label>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={newLabel.slug}
                  onChange={(e) => setNewLabel({ ...newLabel, slug: e.target.value })}
                  placeholder=" "
                  className="peer w-full px-4 pt-5 pb-2 border border-border bg-background text-foreground rounded-xl text-sm font-mono focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all"
                />
                <label className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground transition-all duration-200 pointer-events-none peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:text-brand-600 peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px]">
                  Código (slug)
                </label>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={newLabel.description}
                  onChange={(e) => setNewLabel({ ...newLabel, description: e.target.value })}
                  placeholder=" "
                  className="peer w-full px-4 pt-5 pb-2 border border-border bg-background text-foreground rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all"
                />
                <label className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground transition-all duration-200 pointer-events-none peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:text-brand-600 peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px]">
                  Descripción (opcional)
                </label>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-2">Color</label>
                <div className="flex flex-wrap gap-2">
                  {["#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#6b7280", "#1f2937"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewLabel({ ...newLabel, color: c })}
                      className={`h-8 w-8 rounded-full transition-all ${newLabel.color === c ? "ring-2 ring-offset-2 ring-brand-400 scale-110" : "hover:scale-110 hover:ring-1 hover:ring-gray-300"}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2.5 text-sm text-muted-foreground cursor-pointer select-none">
                <input type="checkbox" checked={newLabel.showInSidebar} onChange={(e) => setNewLabel({ ...newLabel, showInSidebar: e.target.checked })} className="rounded border-border text-brand-600 focus:ring-brand-500 h-4 w-4" />
                Mostrar en sidebar
              </label>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowNewLabel(false)} className="px-5 py-2.5 text-sm text-muted-foreground rounded-full hover:bg-muted font-semibold transition-colors">Cancelar</button>
              <button
                onClick={async () => {
                  if (!newLabel.label.trim() || !newLabel.slug.trim()) return;
                  await api.post("/chats/labels", { tenantId, ...newLabel });
                  loadLabels();
                  setShowNewLabel(false);
                  setNewLabel({ label: "", slug: "", description: "", color: "#6b7280", showInSidebar: false });
                }}
                className="px-5 py-2.5 text-sm rounded-full bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30"
              >
                Crear etiqueta
              </button>
            </div>
          </div>
        </div>
      )}

      {editingLabel && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <div className="absolute inset-0 bg-brand-900/60 backdrop-blur-sm" onClick={() => setEditingLabel(null)} />
          <div className="relative bg-card text-card-foreground rounded-3xl shadow-2xl w-full max-w-sm mx-4 p-6 border border-border">
            <h3 className="text-lg font-extrabold text-foreground mb-1 tracking-tight">Editar etiqueta</h3>
            <p className="text-xs text-muted-foreground mb-5">Modifica las propiedades de la etiqueta</p>
            <div className="space-y-4">
              <div className="relative">
                <input
                  type="text"
                  value={editingLabel.label}
                  onChange={(e) => setEditingLabel({ ...editingLabel, label: e.target.value })}
                  placeholder=" "
                  className="peer w-full px-4 pt-5 pb-2 border border-border bg-background text-foreground rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all"
                />
                <label className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground transition-all duration-200 pointer-events-none peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:text-brand-600 peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px]">
                  Nombre
                </label>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={editingLabel.description}
                  onChange={(e) => setEditingLabel({ ...editingLabel, description: e.target.value })}
                  placeholder=" "
                  className="peer w-full px-4 pt-5 pb-2 border border-border bg-background text-foreground rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all"
                />
                <label className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground transition-all duration-200 pointer-events-none peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:text-brand-600 peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px]">
                  Descripción
                </label>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-2">Color</label>
                <div className="flex flex-wrap gap-2">
                  {["#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#6b7280", "#1f2937"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setEditingLabel({ ...editingLabel, color: c })}
                      className={`h-8 w-8 rounded-full transition-all ${editingLabel.color === c ? "ring-2 ring-offset-2 ring-brand-400 scale-110" : "hover:scale-110 hover:ring-1 hover:ring-gray-300"}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2.5 text-sm text-muted-foreground cursor-pointer select-none">
                <input type="checkbox" checked={editingLabel.showInSidebar} onChange={(e) => setEditingLabel({ ...editingLabel, showInSidebar: e.target.checked })} className="rounded border-border text-brand-600 focus:ring-brand-500 h-4 w-4" />
                Mostrar en sidebar
              </label>
            </div>
            <div className="flex items-center justify-between mt-6">
              <button
                onClick={async () => { await api.delete(`/chats/labels/${editingLabel.id}`); loadLabels(); setEditingLabel(null); }}
                className="px-4 py-2.5 text-sm text-red-600 rounded-full hover:bg-red-50 font-semibold transition-colors"
              >
                Eliminar
              </button>
              <div className="flex gap-2">
                <button onClick={() => setEditingLabel(null)} className="px-5 py-2.5 text-sm text-muted-foreground rounded-full hover:bg-muted font-semibold transition-colors">Cancelar</button>
                <button
                  onClick={async () => {
                    await api.put(`/chats/labels/${editingLabel.id}`, { label: editingLabel.label, description: editingLabel.description, color: editingLabel.color, showInSidebar: editingLabel.showInSidebar });
                    loadLabels();
                    setEditingLabel(null);
                  }}
                  className="px-5 py-2.5 text-sm rounded-full transition-colors bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30"
                >
                  Guardar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-6">
        {labels.length === 0 && !showNewLabel ? (
          <div className="mx-auto max-w-md">
            <ListEmpty icon={Tag} title="Sin etiquetas" hint="Crea etiquetas para clasificar las conversaciones." />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {labels.map((lbl) => (
              <div key={lbl.id} className="group flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${lbl.color}1f` }}>
                  <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: lbl.color }} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-foreground">{lbl.label}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">{lbl.slug}</p>
                  {lbl.showInSidebar && <Pill tone="brand" className="mt-1.5">En el menú lateral</Pill>}
                </div>
                <button
                  type="button"
                  title="Editar etiqueta"
                  onClick={() => setEditingLabel({ id: lbl.id, label: lbl.label, slug: lbl.slug, description: lbl.description || "", color: lbl.color, showInSidebar: lbl.showInSidebar })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-all hover:bg-muted hover:text-foreground group-hover:opacity-100"
                >
                  <Settings2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
