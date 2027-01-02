import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Webhook, Trash2, Edit3, Loader2, Save, ToggleLeft, ToggleRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { ConfirmModal } from "@/components/ConfirmModal";
import { ModalShell } from "@/components/form-ui";
import { Pill, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  enabled: boolean;
  secret: string | null;
  createdAt: string;
}

const AVAILABLE_EVENTS = [
  { key: "message_created", label: "Mensaje creado", payload: `{
  "message": {
    "id", "direction", "content",
    "messageType", "status", "createdAt"
  },
  "conversation": {
    "id", "contactId", "contactName",
    "status", "inboxId"
  },
  "contact": {
    "id", "firstName", "lastName",
    "phone", "email", "tags", ...
  },
  "inbox": { "id", "name", "channel" }
}` },
  { key: "link_clicked", label: "Enlace de flujo abierto", payload: `{
  "link": {
    "id", "title", "url",
    "flowId", "clickedAt"
  },
  "conversation": {
    "id", "contactId", "contactName",
    "recordId", "inboxId"
  },
  "inbox": { "id", "name", "channel" }
}` },
  { key: "contact_created", label: "Contacto creado", payload: `{
  "id", "firstName", "lastName",
  "phone", "email", "documentType",
  "documentNumber", "gender", "city",
  "region", "status", "channelSource",
  "score", "tags", "customData",
  "createdAt"
}` },
  { key: "contact_updated", label: "Contacto actualizado", payload: `{
  "id", "firstName", "lastName",
  "phone", "email", "documentType",
  "documentNumber", "gender", "city",
  "region", "status", "channelSource",
  "score", "tags", "customData",
  "updatedAt"
}` },
  { key: "campaign_started", label: "Campaña iniciada", payload: `{
  "campaignId": "uuid",
  "campaignName": "string",
  "channel": "sms|whatsapp|llamada",
  "sendId": "uuid",
  "totalRecipients": 150
}` },
  { key: "campaign_completed", label: "Campaña completada", payload: `{
  "campaignId": "uuid",
  "campaignName": "string",
  "channel": "sms|whatsapp|llamada",
  "sendId": "uuid",
  "totalRecipients": 150,
  "totalSent": 145,
  "totalFailed": 5
}` },
];

export function Webhooks() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";

  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<WebhookItem | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const fetchWebhooks = () => {
    setLoading(true);
    api.get<WebhookItem[]>("/user-webhooks", { params: { tenantId } })
      .then(({ data }) => setWebhooks(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { if (tenantId) fetchWebhooks(); }, [tenantId]);

  const handleToggle = async (wh: WebhookItem) => {
    await api.put(`/user-webhooks/${wh.id}`, { enabled: !wh.enabled });
    fetchWebhooks();
  };

  const handleDelete = async (id: string) => {
    await api.delete(`/user-webhooks/${id}`);
    fetchWebhooks();
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <button onClick={() => navigate(`/${slug}/integraciones`)} className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Integraciones
        </button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Webhooks</h1>
            <p className="mt-1 text-sm text-muted-foreground">Recibe notificaciones HTTP cuando ocurren eventos en tu cuenta</p>
          </div>
          <button onClick={() => { setEditing(null); setShowModal(true); }} className={btnPrimary}>
            <Plus className="h-4 w-4" /> Añadir webhook
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-4">
        <div className="max-w-3xl">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : webhooks.length === 0 ? (
            <div className="rounded-3xl border border-border bg-card px-6 py-16 text-center shadow-sm">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Webhook className="h-6 w-6" />
              </span>
              <p className="text-sm font-bold text-foreground">No hay webhooks configurados</p>
              <p className="mt-1 text-sm text-muted-foreground">Crea uno para recibir notificaciones en tiempo real</p>
            </div>
          ) : (
            <div className="space-y-3">
              {webhooks.map((wh) => (
                <div key={wh.id} className={`rounded-3xl border border-border bg-card p-5 shadow-sm transition-colors ${wh.enabled ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-foreground">{wh.name}</p>
                        <Pill tone={wh.enabled ? "success" : "neutral"}>{wh.enabled ? "Activo" : "Inactivo"}</Pill>
                      </div>
                      <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{wh.url}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {wh.events.map((ev) => (
                          <Pill key={ev} tone="brand">{AVAILABLE_EVENTS.find(e => e.key === ev)?.label || ev}</Pill>
                        ))}
                      </div>
                    </div>
                    <div className="ml-3 flex shrink-0 items-center gap-1">
                      <button onClick={() => handleToggle(wh)} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" title={wh.enabled ? "Desactivar" : "Activar"}>
                        {wh.enabled ? <ToggleRight className="h-4 w-4 text-green-500" /> : <ToggleLeft className="h-4 w-4" />}
                      </button>
                      <button onClick={() => { setEditing(wh); setShowModal(true); }} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"><Edit3 className="h-4 w-4" /></button>
                      <button onClick={() => setDeleteId(wh.id)} className="rounded-full p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/15"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <ConfirmModal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        onConfirm={async () => { if (deleteId) await handleDelete(deleteId); setDeleteId(null); }}
        title="Eliminar webhook"
        description="¿Eliminar este webhook?"
        confirmLabel="Eliminar"
        variant="danger"
      />
      {showModal && <WebhookModal tenantId={tenantId} webhook={editing} onClose={() => setShowModal(false)} onSaved={() => { setShowModal(false); fetchWebhooks(); }} />}
    </div>
  );
}

function WebhookModal({ tenantId, webhook, onClose, onSaved }: { tenantId: string; webhook: WebhookItem | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(webhook?.name || "");
  const [url, setUrl] = useState(webhook?.url || "");
  const [secret, setSecret] = useState(webhook?.secret || "");
  const [events, setEvents] = useState<Set<string>>(new Set(webhook?.events || []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const toggleEvent = (key: string) => {
    setEvents((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  };

  const handleSave = async () => {
    if (!url.trim() || !name.trim() || events.size === 0) { setError("Completa todos los campos y selecciona al menos un evento"); return; }
    setSaving(true); setError("");
    try {
      if (webhook) {
        await api.put(`/user-webhooks/${webhook.id}`, { name, url, events: Array.from(events), secret: secret || null });
      } else {
        await api.post("/user-webhooks", { tenantId, name, url, events: Array.from(events), secret: secret || null });
      }
      onSaved();
    } catch (err: any) { setError(err.response?.data?.message || "Error al guardar"); } finally { setSaving(false); }
  };

  return (
    <ModalShell title={webhook ? "Editar webhook" : "Añadir nuevo webhook"} onClose={onClose} busy={saving} wide>
      <div>
        <div className="space-y-4 p-6">
          <p className="text-xs text-muted-foreground">Los webhooks envían notificaciones HTTP POST a tu URL cuando ocurren eventos en tu cuenta.</p>
          <div>
            <label className="text-[11px] text-muted-foreground font-medium mb-1 block">Nombre del webhook</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Mi webhook" className={inputBase} />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-medium mb-1 block">URL del webhook</label>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/api/webhook" className={`${inputBase} font-mono`} />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-medium mb-1 block">Secret (opcional)</label>
            <input type="text" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Token secreto para verificar firma HMAC" className={`${inputBase} font-mono`} />
            <p className="text-[10px] text-muted-foreground mt-1">Se enviará una firma HMAC-SHA256 en el header X-Webhook-Signature</p>
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground font-medium mb-2 block">Eventos suscritos</label>
            <div className="space-y-1.5">
              {AVAILABLE_EVENTS.map((ev) => (
                <label key={ev.key} className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-border hover:bg-muted cursor-pointer transition-colors group relative">
                  <input type="checkbox" checked={events.has(ev.key)} onChange={() => toggleEvent(ev.key)} className="rounded border-border text-brand-600 focus:ring-brand-500" />
                  <span className="text-sm text-foreground flex-1">{ev.label}</span>
                  <span className="text-[10px] text-muted-foreground font-mono">{ev.key}</span>
                  <div className="absolute z-30 bottom-full left-0 mb-1 w-80 px-3 py-2.5 rounded-lg bg-gray-900 text-white text-[10px] shadow-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-150">
                    <p className="font-semibold mb-1 text-muted-foreground">Payload:</p>
                    <pre className="font-mono whitespace-pre text-[9px] text-green-300 leading-relaxed">{ev.payload}</pre>
                  </div>
                </label>
              ))}
            </div>
          </div>
          {error && <p className="text-xs text-red-600 bg-red-50 dark:bg-red-500/15 dark:text-red-300 px-3 py-2 rounded-xl">{error}</p>}
        </div>
        <div className="px-6 py-4 border-t border-border flex justify-end gap-2">
          <button onClick={onClose} className={btnSecondary}>Cancelar</button>
          <button onClick={handleSave} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
            {webhook ? "Guardar cambios" : "Crear webhook"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
