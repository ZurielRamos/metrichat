import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Plus, Megaphone, MessageSquare, Phone, Send, Mail } from "lucide-react";
import { ModalShell } from "@/components/form-ui";
import { Pill, btnPrimary, btnSecondary, inputBase, type Tone } from "@/components/ui/module-ui";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import axios from "axios";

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

const channels = [
  {
    value: "sms",
    label: "SMS",
    description: "Mensajes de texto cortos y directos",
    icon: MessageSquare,
    
    activeColor: "border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/30",
  },
  {
    value: "whatsapp",
    label: "WhatsApp",
    description: "Mensajes enriquecidos con plantillas",
    icon: Send,
    
    activeColor: "border-green-500 bg-green-50 text-green-700 ring-2 ring-green-200 dark:bg-green-500/15 dark:text-green-300 dark:ring-green-500/30",
  },
  {
    value: "email",
    label: "Email",
    description: "Correos electrónicos personalizados",
    icon: Mail,
    
    activeColor: "border-purple-500 bg-purple-50 text-purple-700 ring-2 ring-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:ring-purple-500/30",
  },
  {
    value: "llamada",
    label: "Llamada",
    description: "Llamadas automatizadas de voz",
    icon: Phone,
    
    activeColor: "border-orange-500 bg-orange-50 text-orange-700 ring-2 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30",
  },
];

export function Campaigns() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const { user } = useAuth();
  const currentTenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = currentTenant?.tenantId;

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  // Create form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [channel, setChannel] = useState("sms");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadCampaigns();
  }, [tenantId]);

  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const { data } = await api.get<Campaign[]>("/campaigns", {
        params: tenantId ? { tenantId } : {},
      });
      setCampaigns(data);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.post<Campaign>("/campaigns", {
        name,
        description,
        channel,
        segments: [],
        tenantId,
      });
      setShowModal(false);
      resetForm();
      navigate(`/${slug}/campaigns/${data.id}`);
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setChannel("sms");
  };

  const statusTones: Record<string, Tone> = {
    draft: "neutral",
    active: "success",
    completed: "info",
    paused: "warning",
  };

  const channelIcon = (ch: string | null) => {
    switch (ch?.toLowerCase()) {
      case "sms":
        return <MessageSquare className="h-5 w-5 text-blue-500" />;
      case "whatsapp":
        return (
          <svg className="h-5 w-5 text-green-500" viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
          </svg>
        );
      case "email":
        return <Mail className="h-5 w-5 text-purple-500" />;
      case "llamada":
        return <Phone className="h-5 w-5 text-orange-500" />;
      default:
        return <Megaphone className="h-5 w-5 text-muted-foreground" />;
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Campañas</h1>
            <p className="mt-1 text-sm text-muted-foreground">Crea y gestiona campañas publicitarias</p>
          </div>
          <button type="button" onClick={() => setShowModal(true)} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            Nueva Campaña
          </button>
        </div>
      </div>

      {/* Content */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' }} className="flex-1 min-h-0 overflow-auto py-4">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-700" />
          </div>
        ) : campaigns.length === 0 ? (
          <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Megaphone className="h-8 w-8" />
              </div>
              <h2 className="text-sm font-bold text-foreground">
                Sin campañas creadas
              </h2>
              <p className="text-muted-foreground mt-2 text-sm max-w-md">
                Las campañas te permiten segmentar tu base de clientes y enviar comunicaciones
                personalizadas por SMS, WhatsApp o llamada.
              </p>
              <button type="button" onClick={() => setShowModal(true)} className={`${btnPrimary} mt-4`}>
                <Plus className="h-4 w-4" />
                Crear primera campaña
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {campaigns.map((c) => (
              <div
                key={c.id}
                onClick={() => navigate(`/${slug}/campaigns/${c.id}`)}
                className="cursor-pointer rounded-3xl border border-border bg-card p-6 shadow-sm transition hover:border-brand-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    {channelIcon(c.channel)}
                    <h3 className="font-semibold text-foreground">{c.name}</h3>
                  </div>
                  <Pill tone={statusTones[c.status] || "neutral"}>{c.status}</Pill>
                </div>
                {c.description && (
                  <p className="text-sm text-muted-foreground mb-3">{c.description}</p>
                )}
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {c.matchedCount.toLocaleString()} clientes
                  </span>
                  <span className="text-xs text-muted-foreground uppercase">
                    {c.channel || "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </motion.div>

      {showModal && (
        <ModalShell title="Nueva Campaña" busy={saving} onClose={() => { setShowModal(false); resetForm(); }}>
          <div className="space-y-5 px-6 py-5">
            <p className="text-sm text-muted-foreground">
              Define los datos básicos de tu campaña. Podrás configurar la segmentación y el mensaje después.
            </p>
                  {/* Name */}
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1.5">
                      Nombre de la campaña
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej: Promoción fin de semana"
                      className={inputBase}
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Un nombre descriptivo te ayudará a identificarla rápidamente.
                    </p>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1.5">
                      Descripción
                      <span className="text-muted-foreground font-normal ml-1">(opcional)</span>
                    </label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ej: Campaña dirigida a clientes premium con bonos activos"
                      rows={3}
                      className={`${inputBase} resize-none`}
                    />
                  </div>

                  {/* Channel */}
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-2">
                      Canal de comunicación
                    </label>
                    <p className="text-xs text-muted-foreground mb-3">
                      Selecciona cómo llegarás a tus clientes.
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      {channels.map((ch) => {
                        const Icon = ch.icon;
                        const isActive = channel === ch.value;
                        return (
                          <button
                            key={ch.value}
                            type="button"
                            onClick={() => setChannel(ch.value)}
                            className={cn(
                              "flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all cursor-pointer",
                              isActive ? ch.activeColor : "border-border hover:border-border bg-card"
                            )}
                          >
                            <Icon className={cn("h-6 w-6", isActive ? "" : "text-muted-foreground")} />
                            <span className={cn("text-sm font-medium", isActive ? "" : "text-muted-foreground")}>
                              {ch.label}
                            </span>
                            <span className="text-[10px] text-muted-foreground text-center leading-tight">
                              {ch.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button type="button" onClick={() => { setShowModal(false); resetForm(); }} className={btnSecondary}>
                Cancelar
              </button>
              <button type="button" onClick={handleCreate} disabled={saving || !name.trim()} className={btnPrimary}>
                {saving ? "Creando..." : "Crear Campaña"}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
