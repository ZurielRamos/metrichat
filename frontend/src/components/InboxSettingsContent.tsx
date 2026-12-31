import { NumberField } from "@/components/ui/number-field";
import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Save, Trash2, Wifi, WifiOff, CheckCircle2, XCircle, Loader2, AlertTriangle, Settings2, FileText, MessageCircle, Mail } from "lucide-react";
import { api } from "@/services/api";
import { AutomationsSection } from "./AutomationsSection";
import { FirstMessageTemplateSection } from "./FirstMessageTemplateSection";

interface Inbox {
  id: string;
  tenantId: string;
  name: string;
  channel: string;
  status: string;
  channelName: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  pageId: string | null;
  accessToken: string | null;
  metadata: Record<string, any> | null;
  createdAt: string;
}

/**
 * Reusable inbox settings content — renders without its own page header.
 * Can be used inside InboxSettings page or embedded in Canales panel.
 */
export function InboxSettingsContent({ inboxId, onDeleted }: { inboxId: string; onDeleted?: () => void }) {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");

  // WhatsApp connect
  const [connecting, setConnecting] = useState(false);
  const [waConfig, setWaConfig] = useState<{ appId: string; configId: string; featureType?: string | null; coexistenceFeatureType?: string | null } | null>(null);


  // Email config
  const [smtpForm, setSmtpForm] = useState({ host: "", port: 465, secure: true, user: "", pass: "", fromName: "", fromEmail: "", defaultSubject: "" });
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpSaved, setSmtpSaved] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{ success: boolean; error?: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    api.get<Inbox>(`/chats/inboxes/${inboxId}`)
      .then(({ data }) => {
        setInbox(data);
        setName(data.name);
        if (data.channel === "email") {
          const smtp = data.metadata?.smtp || {};
          setSmtpForm({
            host: smtp.host || "",
            port: smtp.port || 465,
            secure: smtp.secure ?? true,
            user: smtp.user || "",
            pass: smtp.pass || "",
            fromName: smtp.fromName || "",
            fromEmail: smtp.fromEmail || "",
            defaultSubject: smtp.defaultSubject || "",
          });
        }
        if (data.channel === "whatsapp" && data.status !== "connected") preloadWaConfig();
      })
      .finally(() => setLoading(false));
  }, [inboxId]);

  const preloadWaConfig = async () => {
    try {
      const { data } = await api.get("/chats/whatsapp/config");
      setWaConfig(data);
    } catch {}
  };

  const handleWhatsAppConnect = (coexistence = false) => {
    if (!inbox || !waConfig) return;
    if (!waConfig.configId) { alert("Falta el WhatsApp Config ID (META_WA_CONFIG_ID) en el servidor. No se puede iniciar el Embedded Signup."); return; }
    if (!waConfig.appId) { alert("Falta el App ID (META_APP_ID) en el servidor."); return; }
    setConnecting(true);

    const FB = (window as any).FB;
    if (!FB) { alert("Facebook SDK no cargado. Recarga la página."); setConnecting(false); return; }

    FB.init({ appId: waConfig.appId, xfbml: true, version: "v21.0" });

    FB.login(
      (response: any) => {
        if (response.authResponse?.code) {
          api.post("/chats/whatsapp/embedded-signup", {
            code: response.authResponse.code,
            inboxId: inbox.id,
          }).then(({ data }) => {
            setInbox(data);
            setConnecting(false);
          }).catch(() => { setConnecting(false); });
        } else { setConnecting(false); }
      },
      {
        config_id: waConfig.configId,
        response_type: "code",
        override_default_response_type: true,
        // Mismos extras que el enlace de onboarding de Meta. En coexistencia se
        // fuerza el featureType de la app WhatsApp Business; si no, solo se usa
        // el del servidor (META_WA_FEATURE_TYPE) cuando está definido.
        extras: {
          setup: {},
          ...(coexistence
            ? { featureType: waConfig.coexistenceFeatureType || "whatsapp_business_app_onboarding" }
            : waConfig.featureType ? { featureType: waConfig.featureType } : {}),
          sessionInfoVersion: "3",
          version: "v4",
        },
      }
    );
  };

  const handleSmtpSave = async () => {
    if (!inbox || !smtpForm.host || !smtpForm.user || !smtpForm.pass) return;
    setSmtpSaving(true);
    setSmtpTestResult(null);
    try {
      await api.put(`/chats/inboxes/${inbox.id}/smtp`, smtpForm);
      setSmtpSaved(true);
      setTimeout(() => setSmtpSaved(false), 2000);
      // Refresh inbox
      const { data } = await api.get<Inbox>(`/chats/inboxes/${inbox.id}`);
      setInbox(data);
    } catch {} finally { setSmtpSaving(false); }
  };

  const handleSmtpTest = async () => {
    if (!inbox || !smtpForm.host || !smtpForm.user || !smtpForm.pass) return;
    setSmtpTesting(true);
    setSmtpTestResult(null);
    try {
      const { data } = await api.post(`/chats/inboxes/${inbox.id}/smtp/test`, smtpForm);
      setSmtpTestResult(data);
    } catch (err: any) {
      setSmtpTestResult({ success: false, error: "Error de conexión" });
    } finally { setSmtpTesting(false); }
  };

  const handleSave = async () => {
    if (!inbox || !name.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.put<Inbox>(`/chats/inboxes/${inbox.id}`, { name: name.trim() });
      setInbox(data);
    } catch {} finally { setSaving(false); }
  };

  // Delete modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!inbox || deleteConfirmName !== inbox.name) return;
    setDeleting(true);
    try {
      await api.delete(`/chats/inboxes/${inbox.id}`);
      setShowDeleteModal(false);
      onDeleted?.();
    } catch {} finally {
      setDeleting(false);
    }
  };

  if (loading || !inbox) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-6 py-6">
      <div className="max-w-3xl space-y-5">
        {/* General */}
        <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
          <h2 className="mb-4 flex items-center gap-3 text-base font-extrabold tracking-tight text-foreground"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><Settings2 className="h-4 w-4" /></span>Información general</h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
            </div>
            <button onClick={handleSave} disabled={saving || name.trim() === inbox.name} className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
              <Save className="h-3 w-3" /> {saving ? "Guardando..." : "Guardar"}
            </button>
          </div>
        </div>

        {/* Automatizaciones por palabra clave */}
        <AutomationsSection inboxId={inbox.id} tenantId={inbox.tenantId} />

        {/* Plantilla de bienvenida al primer mensaje (solo WhatsApp) */}
        {inbox.channel === "whatsapp" && (
          <FirstMessageTemplateSection inboxId={inbox.id} />
        )}

        {/* Channel-specific config */}
        {inbox.channel === "form" && (
          <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
            <h2 className="mb-4 flex items-center gap-3 text-base font-extrabold tracking-tight text-foreground"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><FileText className="h-4 w-4" /></span>Formulario</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Configura los campos y apariencia del formulario público vinculado a este canal.
            </p>
            <button
              onClick={async () => {
                try {
                  const { data: forms } = await api.get("/forms", { params: { tenantId: inbox.tenantId } });
                  const linked = forms.find((f: any) => f.inboxId === inbox.id);
                  if (linked) navigate(`/${slug}/forms/${linked.id}`);
                } catch {}
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
            >
              Editar formulario
            </button>
          </div>
        )}

        {inbox.channel === "chat" && (
          <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
            <h2 className="mb-4 flex items-center gap-3 text-base font-extrabold tracking-tight text-foreground"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><MessageCircle className="h-4 w-4" /></span>Chat Widget</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Configura la apariencia del widget y obtén el código para instalarlo en tu sitio web.
            </p>
            <button
              onClick={() => navigate(`/${slug}/chat-widget/${inbox.id}`)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
            >
              Configurar widget
            </button>
          </div>
        )}

        {inbox.channel === "email" && (
          <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
            <h2 className="mb-4 flex items-center gap-3 text-base font-extrabold tracking-tight text-foreground"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><Mail className="h-4 w-4" /></span>Configuración SMTP</h2>
            <p className="text-sm text-muted-foreground mb-4">Configura las credenciales SMTP para enviar correos desde este canal.</p>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Servidor SMTP</label>
                  <input type="text" value={smtpForm.host} onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })} placeholder="smtp.gmail.com" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Puerto</label>
                    <NumberField decimals={0} min={1} max={65535} value={smtpForm.port} onChange={(v) => v != null && setSmtpForm({ ...smtpForm, port: v })} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">SSL/TLS</label>
                    <button
                      type="button"
                      onClick={() => setSmtpForm({ ...smtpForm, secure: !smtpForm.secure })}
                      className={`w-full px-4 py-2 rounded-full border text-sm font-medium transition-colors ${smtpForm.secure ? "border-green-300 dark:border-green-500/40 bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300" : "border-border text-muted-foreground"}`}
                    >
                      {smtpForm.secure ? "Sí" : "No"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Usuario</label>
                  <input type="text" value={smtpForm.user} onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })} placeholder="usuario@dominio.com" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Contraseña</label>
                  <input type="password" value={smtpForm.pass} onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value })} placeholder="••••••••" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre remitente</label>
                  <input type="text" value={smtpForm.fromName} onChange={(e) => setSmtpForm({ ...smtpForm, fromName: e.target.value })} placeholder="Mi Empresa" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Email remitente</label>
                  <input type="email" value={smtpForm.fromEmail} onChange={(e) => setSmtpForm({ ...smtpForm, fromEmail: e.target.value })} placeholder="correo@dominio.com" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Asunto por defecto (conversaciones)</label>
                <input type="text" value={smtpForm.defaultSubject} onChange={(e) => setSmtpForm({ ...smtpForm, defaultSubject: e.target.value })} placeholder="Nuevo mensaje" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                <p className="text-[10px] text-muted-foreground mt-1">Se usa cuando se envía un mensaje desde la conversación</p>
              </div>
            </div>

            <div className="flex items-center gap-2 mt-4">
              <button onClick={handleSmtpTest} disabled={smtpTesting || !smtpForm.host || !smtpForm.user || !smtpForm.pass} className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-orange-300 dark:border-orange-500/40 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-500/10 text-sm font-semibold disabled:opacity-50">
                {smtpTesting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />}
                Probar conexión
              </button>
              <button onClick={handleSmtpSave} disabled={smtpSaving || !smtpForm.host || !smtpForm.user || !smtpForm.pass} className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
                {smtpSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : smtpSaved ? <CheckCircle2 className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                {smtpSaved ? "Guardado" : "Guardar SMTP"}
              </button>
            </div>

            {smtpTestResult && (
              <div className={`mt-3 p-2.5 rounded-lg border text-xs ${smtpTestResult.success ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/25 text-green-700 dark:text-green-300" : "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-300"}`}>
                {smtpTestResult.success ? (
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3" /> Conexión SMTP exitosa</div>
                ) : (
                  <div className="flex items-center gap-1.5"><XCircle className="h-3 w-3" /> {smtpTestResult.error || "Error de conexión"}</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Connection status (WhatsApp, Messenger, Instagram) */}
        {!["email", "form", "chat"].includes(inbox.channel) && (
          <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
            <h2 className="mb-4 flex items-center gap-3 text-base font-extrabold tracking-tight text-foreground"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><Wifi className="h-4 w-4" /></span>Conexión</h2>
            <div className="flex items-center gap-3">
              {inbox.status === "connected" ? (
                <div className="flex items-center gap-2 text-green-600"><Wifi className="h-4 w-4" /><span className="text-sm font-medium">Conectado</span></div>
              ) : (
                <div className="flex items-center gap-2 text-red-500"><WifiOff className="h-4 w-4" /><span className="text-sm font-medium">Desconectado</span></div>
              )}
              {inbox.channelName && <span className="text-xs text-muted-foreground">· {inbox.channelName}</span>}
            </div>
            {inbox.status === "connected" ? (
              <>
                <div className="mt-3 pt-3 border-t border-border space-y-1 text-xs">
                  {inbox.phoneNumberId && <div className="flex justify-between"><span className="text-muted-foreground">Phone Number ID</span><span className="font-mono text-foreground">{inbox.phoneNumberId}</span></div>}
                  {inbox.wabaId && <div className="flex justify-between"><span className="text-muted-foreground">WABA ID</span><span className="font-mono text-foreground">{inbox.wabaId}</span></div>}
                  {inbox.pageId && <div className="flex justify-between"><span className="text-muted-foreground">Page ID</span><span className="font-mono text-foreground">{inbox.pageId}</span></div>}
                </div>
                <button
                  onClick={async () => {
                    try {
                      const { data } = await api.put<Inbox>(`/chats/inboxes/${inbox.id}`, {
                        status: "disconnected",
                        accessToken: null,
                        pageId: null,
                        phoneNumberId: null,
                        wabaId: null,
                        channelName: null,
                      });
                      setInbox(data);
                    } catch {}
                  }}
                  className="mt-3 flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-sm font-semibold"
                >
                  <WifiOff className="h-3 w-3" /> Desconectar
                </button>
              </>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    if (inbox.channel === "whatsapp") {
                      handleWhatsAppConnect();
                    } else {
                      window.location.href = `/api/chats/oauth/connect?inboxId=${inbox.id}&channel=${inbox.channel}`;
                    }
                  }}
                  disabled={connecting || (inbox.channel === "whatsapp" && !waConfig)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {connecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />}
                  {connecting ? "Conectando..." : "Conectar"}
                </button>
                {inbox.channel === "whatsapp" && (
                  <button
                    onClick={() => handleWhatsAppConnect(true)}
                    disabled={connecting || !waConfig}
                    title="Para un número que ya usas en la app WhatsApp Business del celular. Podrás seguir usando la app y tu historial se sincroniza."
                    className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-green-600 text-green-700 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-500/10 text-sm font-semibold disabled:opacity-50"
                  >
                    Conectar número de la app WhatsApp Business
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Danger zone */}
        <div className="bg-card rounded-3xl border border-border dark:border-border p-6 shadow-sm">
          <h2 className="mb-2 flex items-center gap-3 text-base font-extrabold tracking-tight text-red-600 dark:text-red-400"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400"><AlertTriangle className="h-4 w-4" /></span>Zona de peligro</h2>
          <p className="text-sm text-muted-foreground mb-3">Eliminar este canal borrará todas las conversaciones asociadas.</p>
          <button onClick={() => setShowDeleteModal(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-sm font-semibold">
            <Trash2 className="h-3 w-3" /> Eliminar canal
          </button>
        </div>
      </div>

      {/* Delete confirmation modal */}
      {showDeleteModal && inbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 backdrop-blur-sm">
          <div className="bg-card rounded-3xl shadow-2xl w-full max-w-md p-6 mx-4 border border-border">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="h-5 w-5 text-red-500" />
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">Eliminar canal</h2>
            </div>
            <p className="text-sm text-muted-foreground mb-1">
              Esta acción no se puede deshacer. Se eliminará el canal <strong>{inbox.name}</strong> y todas sus conversaciones asociadas.
            </p>
            <p className="text-sm text-muted-foreground mb-4">
              Escribe <strong>{inbox.name}</strong> para confirmar:
            </p>
            <input
              type="text"
              value={deleteConfirmName}
              onChange={(e) => setDeleteConfirmName(e.target.value)}
              placeholder={inbox.name}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-red-300 mb-4 bg-background focus:border-brand-500"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowDeleteModal(false); setDeleteConfirmName(""); }}
                className="px-4 py-2 rounded-full border border-border text-sm text-muted-foreground hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                onClick={handleDelete}
                disabled={deleteConfirmName !== inbox.name || deleting}
                className="px-4 py-2 rounded-full bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
