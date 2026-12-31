import { useState, useEffect, useRef } from "react";
import { useNavigate, useParams, Outlet } from "react-router-dom";
import { Loader2, Megaphone, Phone, Mail, X, Trash2, Smartphone } from "lucide-react";
import { WhatsAppIcon } from "@/components/ChannelIcons";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import axios from "axios";
import { AddButton, ListEmpty, ListItem, ListPanel, Pill, type Tone } from "@/components/ui/module-ui";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

interface Campaign {
  id: string;
  name: string;
  description: string | null;
  status: string;
  channel: string | null;
  matchedCount: number;
  createdAt: string;
}

interface InboxOption {
  id: string;
  name: string;
  channel: string;
  /** Elegibilidad ya resuelta por el backend (p. ej. dominio verificado). */
  connected: boolean;
  channelName: string | null;
}

const channelMeta: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; color: string; activeColor: string }> = {
  sms: { label: "SMS", icon: Smartphone, color: "border-blue-200 bg-blue-50 text-blue-700", activeColor: "border-blue-500 bg-blue-50 ring-2 ring-blue-200" },
  whatsapp: { label: "WhatsApp", icon: WhatsAppIcon, color: "border-green-200 bg-green-50 text-green-700", activeColor: "border-green-500 bg-green-50 ring-2 ring-green-200" },
  email: { label: "Email", icon: Mail, color: "border-purple-200 bg-purple-50 text-purple-700", activeColor: "border-purple-500 bg-purple-50 ring-2 ring-purple-200" },
  email_transaccional: { label: "Email", icon: Mail, color: "border-purple-200 bg-purple-50 text-purple-700", activeColor: "border-purple-500 bg-purple-50 ring-2 ring-purple-200" },
  llamada: { label: "Llamada", icon: Phone, color: "border-orange-200 bg-orange-50 text-orange-700", activeColor: "border-orange-500 bg-orange-50 ring-2 ring-orange-200" },
};


const statusLabels: Record<string, string> = {
  draft: "Borrador",
  active: "Activa",
  paused: "Pausada",
  completed: "Enviada",
};
const STATUS_TONES: Record<string, Tone> = { draft: "neutral", active: "success", paused: "warning", completed: "info" };
const CHANNEL_LABELS: Record<string, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "Email", email_transaccional: "Email", llamada: "Llamada" };

export function Campanas() {
  const navigate = useNavigate();
  const { slug, campaignId } = useParams();
  const { user } = useAuth();
  const currentTenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = currentTenant?.tenantId;

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedInboxId, setSelectedInboxId] = useState<string | null>(null);
  const [inboxes, setInboxes] = useState<InboxOption[]>([]);
  const [loadingInboxes, setLoadingInboxes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; campaign: Campaign } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadCampaigns();
  }, [tenantId]);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<Campaign[]>("/campaigns", { params: tenantId ? { tenantId } : {} });
      setCampaigns(data);
    } catch {} finally { setLoading(false); }
  };

  const loadInboxes = async () => {
    if (!tenantId) return;
    setLoadingInboxes(true);
    try {
      const { data } = await api.get<InboxOption[]>("/chats/campaign-inboxes", { params: { tenantId } });
      setInboxes(data);
    } catch {} finally { setLoadingInboxes(false); }
  };

  useEffect(() => {
    if (showModal) loadInboxes();
  }, [showModal]);

  useEffect(() => {
    if (!contextMenu) return;
    function handleClick(e: MouseEvent) {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) setContextMenu(null);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [contextMenu]);

  const handleDeleteCampaign = async (campaign: Campaign) => {
    setContextMenu(null);
    try {
      await api.delete(`/campaigns/${campaign.id}`);
      setCampaigns((prev) => prev.filter((c) => c.id !== campaign.id));
      if (campaignId === campaign.id) navigate(`/${slug}/comunicaciones/campanas`, { replace: true });
    } catch {}
  };

  const handleCreate = async () => {
    if (!name.trim() || !selectedInboxId) return;
    const selectedInbox = inboxes.find((i) => i.id === selectedInboxId);
    if (!selectedInbox) return;
    setSaving(true);
    try {
      const { data } = await api.post<Campaign>("/campaigns", {
        name,
        description,
        channel: selectedInbox.channel,
        inboxId: selectedInboxId,
        segments: [],
        tenantId,
      });
      setShowModal(false);
      resetForm();
      loadCampaigns();
      navigate(`/${slug}/comunicaciones/campanas/${data.id}`);
    } catch {} finally { setSaving(false); }
  };

  const resetForm = () => { setName(""); setDescription(""); setSelectedInboxId(null); };

  const channelIcon = (ch: string | null) => {
    switch (ch) {
      case "sms": return <Smartphone className="h-4 w-4 text-blue-500" />;
      case "whatsapp": return <WhatsAppIcon className="h-4 w-4 text-green-500" />;
      case "email": return <Mail className="h-4 w-4 text-purple-500" />;
      case "email_transaccional": return <Mail className="h-4 w-4 text-purple-500" />;
      case "llamada": return <Phone className="h-4 w-4 text-orange-500" />;
      default: return <Megaphone className="h-4 w-4 text-muted-foreground" />;
    }
  };

  return (
    <>
      {/* Lista de campañas */}
      <ListPanel title="Campañas" count={loading ? undefined : campaigns.length} action={<AddButton label="Nueva campaña" onClick={() => setShowModal(true)} />}>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
          </div>
        ) : campaigns.length === 0 ? (
          <ListEmpty icon={Megaphone} title="Sin campañas" hint="Crea tu primera campaña para empezar." />
        ) : (
          campaigns.map((c) => (
            <ListItem
              key={c.id}
              active={campaignId === c.id}
              onClick={() => navigate(`/${slug}/comunicaciones/campanas/${c.id}`)}
              onContextMenu={(e) => { e.preventDefault(); setContextMenu({ x: e.clientX, y: e.clientY, campaign: c }); }}
              leading={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">{channelIcon(c.channel)}</span>}
              title={c.name}
              subtitle={CHANNEL_LABELS[c.channel ?? ""] ?? c.channel ?? "Sin canal"}
              trailing={<Pill tone={STATUS_TONES[c.status] ?? "neutral"}>{statusLabels[c.status] || c.status}</Pill>}
            />
          ))
        )}
      </ListPanel>
      {/* Campaign detail panel */}
      <Outlet />

      {/* Context Menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-[60] w-44 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-1.5 animate-in fade-in zoom-in-95 duration-100"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          <button
            onClick={() => handleDeleteCampaign(contextMenu.campaign)}
            className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors rounded-xl"
          >
            <Trash2 className="h-4 w-4 text-red-400" />
            Eliminar campaña
          </button>
        </div>
      )}

      {/* Create Campaign Modal */}
      <AnimatePresence>
        {showModal && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-brand-900/60 z-50 backdrop-blur-sm" onClick={() => { setShowModal(false); resetForm(); }} />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-card text-card-foreground rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-border" onClick={(e) => e.stopPropagation()}>
                <div className="px-6 pt-6 pb-4 border-b border-border">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-extrabold text-foreground tracking-tight">Nueva Campaña</h2>
                      <p className="text-sm text-muted-foreground mt-0.5">Define los datos básicos de tu campaña.</p>
                    </div>
                    <button onClick={() => { setShowModal(false); resetForm(); }} className="text-muted-foreground hover:text-foreground transition-colors">
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>
                <div className="px-6 py-5 space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-2">Canal</label>
                    {loadingInboxes ? (
                      <div className="flex items-center justify-center py-6">
                        <div className="h-5 w-5 border-2 border-brand-200 border-t-brand-600 rounded-full animate-spin" />
                      </div>
                    ) : inboxes.filter((i) => i.connected).length === 0 ? (
                      <div className="text-center py-4 text-sm text-muted-foreground border border-dashed border-border rounded-2xl">
                        No hay canales conectados para campañas
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto">
                        {inboxes.filter((i) => i.connected).map((inbox) => {
                          const meta = channelMeta[inbox.channel];
                          if (!meta) return null;
                          const Icon = meta.icon;
                          const isActive = selectedInboxId === inbox.id;
                          return (
                            <button
                              key={inbox.id}
                              type="button"
                              onClick={() => setSelectedInboxId(inbox.id)}
                              className={cn(
                                "flex items-center gap-3 p-3 rounded-xl border-2 transition-all cursor-pointer text-left",
                                isActive ? meta.activeColor : "border-border hover:bg-muted bg-card"
                              )}
                            >
                              <div className={cn("h-9 w-9 rounded-lg flex items-center justify-center shrink-0", isActive ? "" : "bg-muted")}>
                                <Icon className={cn("h-4 w-4", isActive ? "" : "text-muted-foreground")} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className={cn("text-sm font-medium truncate", isActive ? "" : "text-foreground")}>{inbox.name}</p>
                                <p className="text-[11px] text-muted-foreground truncate">{meta.label}{inbox.channelName ? ` · ${inbox.channelName}` : ""}</p>
                              </div>
                              <span className={cn("px-1.5 py-0.5 rounded-full text-[9px] font-medium bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300")}>
                                Conectada
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1.5">Nombre</label>
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Promoción fin de semana" className="w-full px-4 py-2.5 border border-border bg-background text-foreground placeholder:text-muted-foreground rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1.5">Descripción <span className="text-muted-foreground font-normal">(opcional)</span></label>
                    <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descripción de la campaña" rows={3} className="w-full px-4 py-2.5 border border-border bg-background text-foreground placeholder:text-muted-foreground rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all resize-none" />
                  </div>
                </div>
                <div className="px-6 py-4 border-t border-border bg-muted flex items-center justify-end gap-3">
                  <Button onClick={() => { setShowModal(false); resetForm(); }} variant="outline" size="sm">Cancelar</Button>
                  <Button onClick={handleCreate} disabled={saving || !name.trim() || !selectedInboxId} size="sm" className="bg-brand-800 hover:bg-brand-700 text-white">
                    {saving ? "Creando..." : "Crear Campaña"}
                  </Button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
