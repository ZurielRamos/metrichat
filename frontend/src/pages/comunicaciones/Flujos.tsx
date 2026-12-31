import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Outlet, useNavigate, useParams } from "react-router-dom";
import { Loader2, Workflow, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { flowsApi, statusLabels, type ConversationFlowSummary } from "./flujos/types";
import { AddButton, ItemIcon, ListEmpty, ListItem, ListPanel, Pill, SearchInput, type Tone } from "@/components/ui/module-ui";

const FLOW_TONES: Record<string, Tone> = { active: "success", inactive: "neutral", draft: "warning" };
import type { FlujosOutletContext } from "./flujos/FlujoEditor";
import { describeTriggers, normalizeTriggers } from "./flujos/triggers";

export function Flujos() {
  const navigate = useNavigate();
  const { slug, flowId } = useParams();
  const { user } = useAuth();
  const tenantId = user?.tenantRoles.find((tr) => tr.tenant.slug === slug)?.tenantId;

  const [flows, setFlows] = useState<ConversationFlowSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    setLoading(true);
    flowsApi
      .get<ConversationFlowSummary[]>("/conversation-flows", { params: { tenantId } })
      .then(({ data }) => setFlows(data))
      .catch(() => toast.error("No se pudieron cargar los flujos"))
      .finally(() => setLoading(false));
  }, [tenantId]);

  const upsertFlow = useCallback((f: ConversationFlowSummary) => {
    setFlows((prev) => {
      const exists = prev.some((p) => p.id === f.id);
      const next = exists ? prev.map((p) => (p.id === f.id ? { ...p, ...f } : p)) : [f, ...prev];
      return [...next].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
    });
  }, []);

  const removeFlow = useCallback((id: string) => setFlows((prev) => prev.filter((f) => f.id !== id)), []);

  const handleCreate = async (name: string, description: string) => {
    if (!tenantId) return;
    const { data } = await flowsApi.post<ConversationFlowSummary>("/conversation-flows", {
      tenantId,
      name,
      description: description || null,
    });
    upsertFlow(data);
    setShowCreate(false);
    toast.success("Flujo creado");
    navigate(`/${slug}/comunicaciones/flujos/${data.id}`);
  };

  const q = search.toLowerCase();
  const filtered = flows.filter(
    (f) => f.name.toLowerCase().includes(q) || (f.description || "").toLowerCase().includes(q),
  );

  const outletContext: FlujosOutletContext = { flows, upsertFlow, removeFlow };

  return (
    <>
      {/* Lista de flujos */}
      <ListPanel
        title="Flujos"
        count={loading ? undefined : flows.length}
        width={flowId ? "w-72" : "w-80"}
        action={<AddButton label="Nuevo flujo" onClick={() => setShowCreate(true)} />}
        toolbar={<SearchInput value={search} onChange={setSearch} placeholder="Buscar flujo..." />}
      >
        {loading ? (
          <div className="space-y-2 p-1">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <ListEmpty icon={Workflow} title={flows.length ? "Sin resultados" : "No hay flujos"} hint={flows.length ? undefined : "Crea uno para responder automáticamente."} />
        ) : (
          filtered.map((f) => {
            const triggerText = describeTriggers(normalizeTriggers(f.triggers)) ?? "";
            return (
              <ListItem
                key={f.id}
                active={flowId === f.id}
                onClick={() => navigate(`/${slug}/comunicaciones/flujos/${f.id}`)}
                leading={<ItemIcon icon={Workflow} className="bg-accent-50 dark:bg-accent-500/15" iconClassName="text-accent-600 dark:text-accent-400" />}
                title={f.name}
                trailing={<Pill tone={FLOW_TONES[f.status]}>{statusLabels[f.status].charAt(0).toUpperCase() + statusLabels[f.status].slice(1)}</Pill>}
              >
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {triggerText ? (
                    <>
                      <Zap className="h-3 w-3 shrink-0 text-accent-600" />
                      <span className="truncate">{triggerText}</span>
                    </>
                  ) : (
                    <span className="truncate">{f.description || "Sin disparadores"}</span>
                  )}
                  <span className="ml-auto shrink-0">{f.runCount} inicios</span>
                </span>
              </ListItem>
            );
          })
        )}
      </ListPanel>
      <Outlet context={outletContext} />

      <CreateFlowModal open={showCreate} onClose={() => setShowCreate(false)} onCreate={handleCreate} />
    </>
  );
}

function CreateFlowModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
    }
  }, [open]);

  if (!open) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onCreate(name.trim(), description.trim());
    } catch {
      toast.error("Error al crear el flujo");
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    "w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-brand-300 focus:ring-1 focus:ring-brand-200";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true" aria-labelledby="create-flow-title">
      <div className="absolute inset-0 bg-brand-900/60 animate-in fade-in duration-150 backdrop-blur-sm" onClick={saving ? undefined : onClose} />
      <form
        onSubmit={submit}
        className="relative bg-card text-card-foreground rounded-3xl shadow-2xl w-full max-w-md mx-4 overflow-hidden animate-in fade-in zoom-in-95 duration-200 border border-border"
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h3 id="create-flow-title" className="text-lg font-extrabold text-foreground tracking-tight">
            Nuevo flujo
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label htmlFor="flow-name" className="block text-xs font-medium text-foreground mb-1">
              Nombre
            </label>
            <input
              id="flow-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Atención al cliente"
              maxLength={255}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="flow-desc" className="block text-xs font-medium text-foreground mb-1">
              Descripción <span className="text-muted-foreground font-normal">(opcional)</span>
            </label>
            <input
              id="flow-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Menú principal con opciones de soporte"
              className={inputClass}
            />
          </div>
        </div>
        <div className="px-5 py-3 border-t border-border flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-full border border-border text-sm font-semibold text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!name.trim() || saving}
            className="flex items-center gap-1.5 px-5 py-2 rounded-full text-sm transition-colors disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30"
          >
            {saving && <Loader2 className="h-3 w-3 animate-spin" />}
            Crear flujo
          </button>
        </div>
      </form>
    </div>
  );
}
