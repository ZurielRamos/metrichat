import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Check } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { EvolutionQrConnect } from "@/components/EvolutionQrConnect";
import { primaryButton, secondaryButton, inputClass } from "@/components/form-ui";
import axios from "axios";
import { channelByKey } from "@/pages/comunicaciones/canales/registry";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

interface Inbox {
  id: string;
  name: string;
  channel: string;
  status: string;
}

interface TenantMember {
  id: string;
  userId: string;
  role: string;
  user: { id: string; name: string; email: string };
}

const STEPS = [
  { n: 2, title: "Crear canal", desc: "Nombra tu canal" },
  { n: 3, title: "Añadir agentes", desc: "Asigna usuarios que atenderán los chats" },
  { n: 4, title: "¡Listo!", desc: "Todo está configurado" },
];

/**
 * Flujo de creación genérico para los canales que aún no tienen uno propio
 * (WhatsApp, Messenger, Instagram, Chat, Formulario y Chat Genérico).
 * El canal llega elegido desde `/canales/nuevo/:channel`.
 */
export function NewInbox({ channel: initialChannel }: { channel: string }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";

  const channel = initialChannel;
  const channelDef = channelByKey(channel);
  const [step, setStep] = useState(2);
  const [name, setName] = useState("");
  const [createdInbox, setCreatedInbox] = useState<Inbox | null>(null);
  const [members, setMembers] = useState<TenantMember[]>([]);
  const [selectedAgents, setSelectedAgents] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);

  // Messenger e Instagram se conectan con un inicio de sesión de Facebook (OAuth).
  const handleConnect = () => {
    if (!createdInbox) return;
    window.location.href = `/api/chats/oauth/connect?inboxId=${createdInbox.id}&channel=${createdInbox.channel}`;
  };

  const handleCreateInbox = async () => {
    if (!name.trim() || !channel) return;
    setCreating(true);
    try {
      const { data } = await api.post<Inbox>("/chats/inboxes", { tenantId, name: name.trim(), channel });
      setCreatedInbox(data);

      // For form channel, create form and navigate to builder
      if (channel === "form") {
        const { data: form } = await api.post("/forms", { tenantId, inboxId: data.id, name: name.trim() });
        navigate(`/${slug}/forms/${form.id}`);
        return;
      }

      // For chat channel, navigate to widget builder
      if (channel === "chat") {
        navigate(`/${slug}/chat-widget/${data.id}`);
        return;
      }

      // Load tenant members
      const { data: m } = await api.get<TenantMember[]>(`/tenants/${tenantId}/members`);
      setMembers(m);
      // Auto-select all as agents
      setSelectedAgents(new Set(m.map((member) => member.userId)));
      setStep(3);
    } catch {} finally { setCreating(false); }
  };

  const toggleAgent = (userId: string) => {
    setSelectedAgents((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-5">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(`/${slug}/comunicaciones/canales`)} aria-label="Volver a canales" className="p-2 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Nuevo canal</h1>
            <p className="text-muted-foreground mt-0.5 text-sm">Conecta un canal de comunicación</p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-8">
        <div className="max-w-4xl mx-auto flex gap-10">
          {/* Stepper */}
          <div className="w-56 shrink-0">
            <div className="space-y-6">
              {STEPS.map((s) => (
                <div key={s.n} className="flex items-start gap-3">
                  <div className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${step > s.n ? "bg-green-500 text-white" : step === s.n ? "bg-brand-600 text-white" : "bg-muted text-muted-foreground"}`}>
                    {step > s.n ? <Check className="h-3.5 w-3.5" /> : s.n - 1}
                  </div>
                  <div>
                    <p className={`text-sm font-medium ${step === s.n ? "text-brand-700 dark:text-brand-300" : step > s.n ? "text-foreground" : "text-muted-foreground"}`}>{s.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Step content */}
          <div className="flex-1">
            {step === 2 && (
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-foreground mb-1">Configurar canal</h2>
                <p className="text-sm text-muted-foreground mb-5">
                  Canal: <span className="font-medium">{channelDef?.label ?? channel}</span>
                </p>
                <div className="space-y-4 max-w-md">
                  <div>
                    <label className="block text-sm font-medium text-foreground mb-1.5">Nombre del canal</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej: Soporte, Ventas, Atención al cliente..."
                      className={inputClass}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Al crear el canal podrás conectar tu cuenta mediante autenticación de Facebook.
                  </p>
                  <div className="flex gap-3 pt-2">
                    <button onClick={() => navigate(`/${slug}/comunicaciones/canales/nuevo`)} className={secondaryButton}>
                      Atrás
                    </button>
                    <button
                      onClick={handleCreateInbox}
                      disabled={!name.trim() || creating}
                      className={primaryButton}
                    >
                      {creating ? "Creando..." : "Crear canal"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-foreground mb-1">Añadir agentes</h2>
                <p className="text-sm text-muted-foreground mb-5">
                  Los agentes asignados recibirán y podrán responder los chats de este canal
                </p>
                <div className="space-y-2 max-w-md">
                  {members.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center bg-muted rounded-2xl">No hay miembros en este tenant.</p>
                  ) : (
                    members.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => toggleAgent(m.userId)}
                        className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border transition-all text-left ${selectedAgents.has(m.userId) ? "border-brand-500 bg-brand-50/60 dark:bg-brand-500/10" : "border-border hover:border-brand-300"}`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">
                            {m.user.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="text-sm font-medium text-foreground">{m.user.name}</p>
                            <p className="text-[11px] text-muted-foreground">{m.user.email}</p>
                          </div>
                        </div>
                        {selectedAgents.has(m.userId) && (
                          <div className="h-5 w-5 rounded-full bg-brand-600 flex items-center justify-center">
                            <Check className="h-3 w-3 text-white" />
                          </div>
                        )}
                      </button>
                    ))
                  )}
                </div>
                <div className="flex gap-3 pt-4 mt-4">
                  {channel === "chat" ? (
                    <button
                      onClick={() => setStep(4)}
                      className={primaryButton}
                    >
                      Continuar
                    </button>
                  ) : channel === "evolution" && createdInbox ? (
                    <div className="w-full">
                      <EvolutionQrConnect
                        inboxId={createdInbox.id}
                        onConnected={() => setStep(4)}
                      />
                      <div className="flex justify-center mt-4">
                        <button onClick={() => setStep(4)} className={secondaryButton}>
                          Omitir por ahora
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={handleConnect}
                        className={primaryButton}
                      >
                        {`Conectar ${channelDef?.label ?? channel}`}
                      </button>
                      <button onClick={() => { setStep(4); }} className={secondaryButton}>
                        Omitir por ahora
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="text-center py-12">
                <div className="h-16 w-16 rounded-full bg-green-100 dark:bg-green-500/15 flex items-center justify-center mx-auto mb-4">
                  <Check className="h-8 w-8 text-green-600 dark:text-green-400" />
                </div>
                <h2 className="text-lg font-extrabold tracking-tight text-foreground mb-2">¡Canal creado!</h2>
                <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
                  Tu canal <strong>{createdInbox?.name}</strong> está listo. Ahora conecta tu cuenta.
                </p>
                <button
                  onClick={() => navigate(`/${slug}/comunicaciones/canales/${createdInbox?.id}`)}
                  className="px-5 py-2.5 text-sm rounded-full bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
                >
                  Ir a configuración
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
