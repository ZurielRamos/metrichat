import { NumberField } from "@/components/ui/number-field";
import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Save, Trash2, Wifi, WifiOff, Phone, MessageCircle, Camera, MessageSquare, Mail, CheckCircle2, XCircle, Loader2, Smartphone, QrCode } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { EvolutionQrConnect } from "@/components/EvolutionQrConnect";
import axios from "axios";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

interface Inbox {
  id: string;
  tenantId: string;
  name: string;
  channel: string;
  status: string;
  channelName: string | null;
  pageId: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  accessToken: string | null;
  metadata: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

const CHANNEL_META: Record<string, { label: string; icon: typeof MessageSquare; color: string; bg: string }> = {
  whatsapp: { label: "WhatsApp", icon: Phone, color: "text-green-600", bg: "bg-green-50" },
  messenger: { label: "Messenger", icon: MessageCircle, color: "text-blue-600", bg: "bg-blue-50" },
  instagram: { label: "Instagram", icon: Camera, color: "text-pink-600", bg: "bg-pink-50" },
  sms: { label: "SMS", icon: Smartphone, color: "text-sky-600", bg: "bg-sky-50" },
  llamada: { label: "Llamada", icon: Phone, color: "text-purple-600", bg: "bg-purple-50" },
  email: { label: "Email", icon: Mail, color: "text-orange-600", bg: "bg-orange-50" },
  chat: { label: "Chat", icon: MessageCircle, color: "text-accent-600", bg: "bg-accent-50" },
  evolution: { label: "Chat Genérico", icon: QrCode, color: "text-emerald-600", bg: "bg-emerald-50" },
};

export function InboxSettings() {
  const { slug, id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);

  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // SMTP config state
  const [smtpForm, setSmtpForm] = useState({ host: "", port: 465, secure: true, user: "", pass: "", fromName: "", fromEmail: "", defaultSubject: "" });
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpSaved, setSmtpSaved] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{ success: boolean; error?: string } | null>(null);

  // SMS config state
  const [smsSender, setSmsSender] = useState("");
  const [smsSaving, setSmsSaving] = useState(false);
  const [smsSaved, setSmsSaved] = useState(false);

  // Mailgun (Email) config state
  const [mailgunForm, setMailgunForm] = useState({ fromName: "", fromEmail: "", defaultSubject: "" });
  const [mailgunSaving, setMailgunSaving] = useState(false);
  const [mailgunSaved, setMailgunSaved] = useState(false);
  const [mailgunDomain, setMailgunDomain] = useState("");
  const [mailgunDnsRecords, setMailgunDnsRecords] = useState<{ type: string; name: string; value: string; purpose: string; valid?: boolean }[]>([]);
  const [mailgunVerifying, setMailgunVerifying] = useState(false);
  const [mailgunVerifyResult, setMailgunVerifyResult] = useState<{ verified: boolean; results?: any[] } | null>(null);

  // Llamada config state
  const [callVoice, setCallVoice] = useState("Mariana");
  const [callSaving, setCallSaving] = useState(false);
  const [callSaved, setCallSaved] = useState(false);

  // Evolution (Chat Genérico) state
  const [showEvolutionQr, setShowEvolutionQr] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api.get<Inbox>(`/chats/inboxes/${id}`)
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
        if (data.channel === "email_transaccional") {
          // Load email domain config from API
          api.get(`/email-config/inbox/${data.id}`).then(({ data: cfg }) => {
            if (cfg) {
              setMailgunForm({ fromName: cfg.fromName || "", fromEmail: cfg.fromEmail || "", defaultSubject: data.metadata?.defaultSubject || "" });
              setMailgunDomain(cfg.domain || "");
            }
          }).catch(() => {});
          // Load DNS records
          api.get(`/email-config/inbox/${data.id}/dns-records`).then(({ data: dns }) => {
            if (dns?.records) setMailgunDnsRecords(dns.records);
          }).catch(() => {});
        }
        if (data.channel === "sms") {
          setSmsSender(data.metadata?.sender || "");
        }
        if (data.channel === "llamada") {
          setCallVoice(data.metadata?.voice || "Mariana");
        }
      })
      .catch(() => navigate(`/${slug}/comunicaciones/canales/administrar`))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSmtpSave = async () => {
    if (!inbox || !smtpForm.host || !smtpForm.user || !smtpForm.pass) return;
    setSmtpSaving(true);
    setSmtpTestResult(null);
    try {
      await api.put(`/chats/inboxes/${inbox.id}/smtp`, smtpForm);
      setSmtpSaved(true);
      setTimeout(() => setSmtpSaved(false), 2000);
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
    } catch {
      setSmtpTestResult({ success: false, error: "Error de conexión" });
    } finally { setSmtpTesting(false); }
  };

  const handleMailgunSave = async () => {
    if (!inbox || !mailgunForm.fromEmail || !mailgunForm.fromName) return;
    setMailgunSaving(true);
    try {
      const tenantId = inbox.tenantId;
      await api.post(`/email-config/inbox/${inbox.id}`, {
        tenantId,
        fromEmail: mailgunForm.fromEmail,
        fromName: mailgunForm.fromName,
        provider: "mailgun",
      });
      // Save defaultSubject in inbox metadata
      await api.put(`/chats/inboxes/${inbox.id}`, { metadata: { ...inbox.metadata, defaultSubject: mailgunForm.defaultSubject } });
      setMailgunSaved(true);
      setTimeout(() => setMailgunSaved(false), 2000);
      // Refresh domain and DNS records
      const domain = mailgunForm.fromEmail.split("@")[1];
      setMailgunDomain(domain);
      const { data: dns } = await api.get(`/email-config/inbox/${inbox.id}/dns-records`);
      if (dns?.records) setMailgunDnsRecords(dns.records);
    } catch {} finally { setMailgunSaving(false); }
  };

  const handleVerifyDomain = async () => {
    if (!inbox) return;
    setMailgunVerifying(true);
    setMailgunVerifyResult(null);
    try {
      const { data } = await api.post(`/email-config/inbox/${inbox.id}/verify`);
      setMailgunVerifyResult(data);
      // Refresh DNS records after verify
      const { data: dns } = await api.get(`/email-config/inbox/${inbox.id}/dns-records`);
      if (dns?.records) setMailgunDnsRecords(dns.records);
    } catch {
      setMailgunVerifyResult({ verified: false, results: [{ record: "Error", status: "error", detail: "No se pudo verificar" }] });
    } finally { setMailgunVerifying(false); }
  };

  const handleSmsSave = async () => {
    if (!inbox) return;
    setSmsSaving(true);
    try {
      await api.put(`/chats/inboxes/${inbox.id}`, {
        metadata: { ...inbox.metadata, sender: smsSender },
      });
      setSmsSaved(true);
      setTimeout(() => setSmsSaved(false), 2000);
    } catch {} finally {
      setSmsSaving(false);
    }
  };

  const handleCallSave = async () => {
    if (!inbox) return;
    setCallSaving(true);
    try {
      await api.put(`/chats/inboxes/${inbox.id}`, {
        metadata: { ...inbox.metadata, voice: callVoice },
      });
      setCallSaved(true);
      setTimeout(() => setCallSaved(false), 2000);
    } catch {} finally {
      setCallSaving(false);
    }
  };

  const handleSave = async () => {
    if (!inbox || !name.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.put<Inbox>(`/chats/inboxes/${inbox.id}`, { name: name.trim() });
      setInbox(data);
    } catch {} finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (!inbox) return;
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
  };

  const handleDelete = async () => {
    if (!inbox) return;
    try {
      await api.delete(`/chats/inboxes/${inbox.id}`);
      navigate(`/${slug}/comunicaciones/canales/administrar`);
    } catch {}
  };

  const handleConnect = () => {
    if (!inbox) return;
    if (inbox.channel === "whatsapp") {
      navigate(`/${slug}/comunicaciones/canales/nuevo`);
    } else {
      window.location.href = `/api/chats/oauth/connect?inboxId=${inbox.id}&channel=${inbox.channel}`;
    }
  };

  if (!inbox && !loading) return null;

  const meta = inbox ? (CHANNEL_META[inbox.channel] || { label: inbox.channel, icon: MessageSquare, color: "text-muted-foreground", bg: "bg-muted" }) : { label: "", icon: MessageSquare, color: "text-muted-foreground", bg: "bg-muted" };
  const Icon = meta.icon;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Hero */}
      <div className="shrink-0 px-1 pt-4 pb-5">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(`/${slug}/comunicaciones/canales`)} className="p-2 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-3xl font-extrabold text-foreground tracking-tight">Configuración de canal</h1>
            <p className="text-muted-foreground mt-0.5 text-sm">{loading ? "" : inbox.name}</p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-8">
        {loading || !inbox ? (
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="bg-card rounded-2xl border border-border p-6 animate-pulse">
              <div className="h-4 w-40 bg-gray-200 rounded mb-4" />
              <div className="space-y-3">
                <div className="h-10 bg-muted rounded-lg" />
                <div className="h-10 bg-muted rounded-lg" />
              </div>
            </div>
            <div className="bg-card rounded-2xl border border-border p-6 animate-pulse">
              <div className="h-4 w-36 bg-gray-200 rounded mb-4" />
              <div className="h-10 bg-muted rounded-lg" />
            </div>
          </div>
        ) : (
        <div className="max-w-2xl mx-auto space-y-6">
          {/* General info */}
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Información general</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Nombre de el canal</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2.5 border border-border rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Canal</label>
                <div className="flex items-center gap-3 px-3 py-2.5 border border-border rounded-2xl bg-muted">
                  <div className={`h-8 w-8 rounded-md flex items-center justify-center ${meta.bg}`}>
                    <Icon className={`h-4 w-4 ${meta.color}`} />
                  </div>
                  <span className="text-sm text-foreground font-medium">{meta.label}</span>
                </div>
              </div>
              <div className="pt-2">
                <button
                  onClick={handleSave}
                  disabled={saving || name.trim() === inbox.name}
                  className="flex items-center gap-2 px-4 py-2 text-sm rounded-full disabled:opacity-50 transition-colors bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
                >
                  <Save className="h-4 w-4" />
                  {saving ? "Guardando..." : "Guardar cambios"}
                </button>
              </div>
            </div>
          </div>

          {/* Connection status / Form builder link / Email config */}
          {inbox.channel === "form" ? (
            <div className="bg-card rounded-2xl border border-border p-6">
              <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Formulario</h2>
              <p className="text-xs text-muted-foreground mb-4">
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
                className="flex items-center gap-2 px-4 py-2 text-sm rounded-full transition-colors bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
              >
                Editar formulario
              </button>
            </div>
          ) : inbox.channel === "chat" ? (
            <div className="bg-card rounded-2xl border border-accent-200 p-6">
              <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Chat Widget</h2>
              <p className="text-xs text-muted-foreground mb-4">
                Configura la apariencia del widget de chat y obtén el código para instalarlo en tu sitio web.
              </p>
              <button
                onClick={() => navigate(`/${slug}/chat-widget/${inbox.id}`)}
                className="flex items-center gap-2 px-4 py-2 text-sm rounded-full transition-colors bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
              >
                Configurar widget
              </button>
            </div>
          ) : inbox.channel === "email" ? (
          <div className="bg-card rounded-2xl border border-orange-200 p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-3 tracking-tight">Configuración SMTP</h2>
            <p className="text-[11px] text-muted-foreground mb-4">Configura las credenciales SMTP para enviar correos desde este canal.</p>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Servidor SMTP</label>
                  <input type="text" value={smtpForm.host} onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })} placeholder="smtp.gmail.com" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Puerto</label>
                    <NumberField decimals={0} min={1} max={65535} value={smtpForm.port} onChange={(v) => v != null && setSmtpForm({ ...smtpForm, port: v })} className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">SSL/TLS</label>
                    <button type="button" onClick={() => setSmtpForm({ ...smtpForm, secure: !smtpForm.secure })} className={`w-full px-4 py-2 rounded-full border text-sm font-medium transition-colors ${smtpForm.secure ? "border-green-300 bg-green-50 text-green-700" : "border-border text-muted-foreground"}`}>
                      {smtpForm.secure ? "Sí" : "No"}
                    </button>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Usuario</label>
                  <input type="text" value={smtpForm.user} onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })} placeholder="usuario@dominio.com" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Contraseña</label>
                  <input type="password" value={smtpForm.pass} onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value })} placeholder="••••••••" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre remitente</label>
                  <input type="text" value={smtpForm.fromName} onChange={(e) => setSmtpForm({ ...smtpForm, fromName: e.target.value })} placeholder="Mi Empresa" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Email remitente</label>
                  <input type="email" value={smtpForm.fromEmail} onChange={(e) => setSmtpForm({ ...smtpForm, fromEmail: e.target.value })} placeholder="correo@dominio.com" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Asunto por defecto (conversaciones)</label>
                <input type="text" value={smtpForm.defaultSubject} onChange={(e) => setSmtpForm({ ...smtpForm, defaultSubject: e.target.value })} placeholder="Nuevo mensaje" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                <p className="text-[10px] text-muted-foreground mt-1">Se usa cuando se envía un mensaje desde la conversación</p>
              </div>
            </div>

            <div className="flex items-center gap-2 mt-4">
              <button onClick={handleSmtpTest} disabled={smtpTesting || !smtpForm.host || !smtpForm.user || !smtpForm.pass} className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-orange-300 text-orange-700 hover:bg-orange-50 text-xs font-semibold disabled:opacity-50">
                {smtpTesting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />}
                Probar conexión
              </button>
              <button onClick={handleSmtpSave} disabled={smtpSaving || !smtpForm.host || !smtpForm.user || !smtpForm.pass} className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
                {smtpSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : smtpSaved ? <CheckCircle2 className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                {smtpSaved ? "Guardado" : "Guardar SMTP"}
              </button>
            </div>

            {smtpTestResult && (
              <div className={`mt-3 p-2.5 rounded-lg border text-xs ${smtpTestResult.success ? "bg-green-50 border-green-200 text-green-700" : "bg-red-50 border-red-200 text-red-700"}`}>
                {smtpTestResult.success ? (
                  <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3" /> Conexión SMTP exitosa</div>
                ) : (
                  <div className="flex items-center gap-1.5"><XCircle className="h-3 w-3" /> {smtpTestResult.error || "Error de conexión"}</div>
                )}
              </div>
            )}
          </div>
          ) : inbox.channel === "email_transaccional" ? (
          <div className="bg-card rounded-2xl border border-red-200 p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-3 tracking-tight">Email</h2>
            <p className="text-[11px] text-muted-foreground mb-4">Configura tu dominio de envío. Los correos se envían desde ese dominio.</p>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre remitente</label>
                  <input type="text" value={mailgunForm.fromName} onChange={(e) => setMailgunForm({ ...mailgunForm, fromName: e.target.value })} placeholder="Mi Empresa" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Email remitente</label>
                  <input type="email" value={mailgunForm.fromEmail} onChange={(e) => setMailgunForm({ ...mailgunForm, fromEmail: e.target.value })} placeholder="noreply@tu-dominio.com" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Asunto por defecto</label>
                <input type="text" value={mailgunForm.defaultSubject} onChange={(e) => setMailgunForm({ ...mailgunForm, defaultSubject: e.target.value })} placeholder="Nuevo mensaje" className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
            </div>

            <div className="flex items-center gap-2 mt-4">
              <button onClick={handleMailgunSave} disabled={mailgunSaving || !mailgunForm.fromEmail || !mailgunForm.fromName} className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
                {mailgunSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : mailgunSaved ? <CheckCircle2 className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                {mailgunSaved ? "Guardado" : "Guardar configuración"}
              </button>
              {mailgunDomain && (
                <button onClick={handleVerifyDomain} disabled={mailgunVerifying} className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-red-300 text-red-700 hover:bg-red-50 text-xs font-semibold disabled:opacity-50">
                  {mailgunVerifying ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />}
                  Verificar dominio
                </button>
              )}
            </div>

            {/* Domain DNS records */}
            {mailgunDomain && (
              <div className="mt-4 border border-border rounded-2xl p-4">
                <h3 className="text-xs font-extrabold text-foreground mb-2 tracking-tight">Registros DNS para: <span className="text-red-600">{mailgunDomain}</span></h3>
                <p className="text-[10px] text-muted-foreground mb-3">Agrega estos registros en tu proveedor de DNS para verificar tu dominio.</p>

                {mailgunDnsRecords.length > 0 ? (
                  <div className="space-y-2">
                    {mailgunDnsRecords.map((record, idx) => (
                      <div key={idx} className={`p-2.5 rounded-lg border text-[11px] ${record.valid ? "bg-green-50 border-green-200" : "bg-muted border-border"}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-foreground">{record.type}</span>
                          {record.valid !== undefined && (
                            <span className={`text-[10px] font-medium ${record.valid ? "text-green-600" : "text-amber-600"}`}>
                              {record.valid ? "✓ Verificado" : "⚠ Pendiente"}
                            </span>
                          )}
                        </div>
                        <div className="text-muted-foreground"><span className="font-medium">Name:</span> {record.name}</div>
                        <div className="text-muted-foreground break-all"><span className="font-medium">Value:</span> {record.value}</div>
                        {record.purpose && <div className="text-muted-foreground mt-1">{record.purpose}</div>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">Guarda la configuración para ver los registros DNS requeridos.</p>
                )}

                {mailgunVerifyResult && (
                  <div className={`mt-3 p-2.5 rounded-lg border text-xs ${mailgunVerifyResult.verified ? "bg-green-50 border-green-200 text-green-700" : "bg-amber-50 border-amber-200 text-amber-700"}`}>
                    {mailgunVerifyResult.verified ? (
                      <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3" /> Dominio verificado correctamente</div>
                    ) : (
                      <div>
                        <div className="flex items-center gap-1.5 mb-1"><XCircle className="h-3 w-3" /> Dominio no verificado</div>
                        {mailgunVerifyResult.results?.map((r: any, i: number) => (
                          <div key={i} className="ml-4 text-[10px]">{r.record}: {r.status === "ok" ? "✓" : `✗ ${r.detail || ""}`}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          ) : inbox.channel === "sms" ? (
          <div className="bg-card rounded-2xl border border-sky-200 p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Configuración SMS</h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Remitente (Sender ID)</label>
                <input
                  type="text"
                  value={smsSender}
                  onChange={(e) => { setSmsSender(e.target.value); setSmsSaved(false); }}
                  placeholder="ej: MiEmpresa (máx. 11 caracteres)"
                  maxLength={11}
                  className="w-full px-3 py-2 rounded-xl border border-border text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Solo caracteres alfanuméricos (a-z, A-Z, 0-9). Máximo 11 caracteres.
                </p>
              </div>

              <button
                onClick={handleSmsSave}
                disabled={smsSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs transition-colors disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
              >
                {smsSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : smsSaved ? <CheckCircle2 className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                {smsSaved ? "Guardado" : "Guardar"}
              </button>

              {/* Note */}
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <p className="text-xs text-amber-800">
                  <strong>Nota:</strong> La funcionalidad de remitente personalizado no está activa de momento. El remitente se mostrará como un número genérico hasta que se complete el registro con el operador.
                </p>
              </div>
            </div>
          </div>
          ) : inbox.channel === "llamada" ? (
          <div className="bg-card rounded-2xl border border-purple-200 p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Configuración de Llamadas</h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1.5">Voz para las llamadas</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {["Mariana", "Penelope", "Conchita", "Mia", "Lucia", "Enrique", "Miguel"].map((voice) => (
                    <button
                      key={voice}
                      type="button"
                      onClick={() => { setCallVoice(voice); setCallSaved(false); }}
                      className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                        callVoice === voice
                          ? "border-purple-500 bg-purple-50 text-purple-700"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {voice}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Selecciona la voz que se utilizará para las llamadas automáticas de este canal.
                </p>
              </div>

              <button
                onClick={handleCallSave}
                disabled={callSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs transition-colors disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25"
              >
                {callSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : callSaved ? <CheckCircle2 className="h-3 w-3" /> : <Save className="h-3 w-3" />}
                {callSaved ? "Guardado" : "Guardar"}
              </button>
            </div>
          </div>
          ) : inbox.channel === "evolution" ? (
          <div className="bg-card rounded-2xl border border-emerald-200 p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Chat Genérico — Estado de conexión</h2>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {inbox.status === "connected" ? (
                  <div className="flex items-center gap-2 text-green-600">
                    <Wifi className="h-4 w-4" />
                    <span className="text-sm font-medium">Conectado</span>
                  </div>
                ) : inbox.status === "pending" ? (
                  <div className="flex items-center gap-2 text-yellow-600">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm font-medium">Conectando...</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-red-500">
                    <WifiOff className="h-4 w-4" />
                    <span className="text-sm font-medium">Desconectado</span>
                  </div>
                )}
                {inbox.channelName && (
                  <span className="text-xs text-muted-foreground">· +{inbox.channelName}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {inbox.status === "connected" && (
                  <>
                    <button
                      onClick={async () => {
                        try {
                          await api.post(`/evolution/instances/${inbox.id}/restart`);
                          const { data } = await api.get<Inbox>(`/chats/inboxes/${inbox.id}`);
                          setInbox(data);
                        } catch {}
                      }}
                      className="px-4 py-1.5 text-xs font-semibold text-muted-foreground border border-border rounded-full hover:bg-muted transition-colors"
                    >
                      Reconectar
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await api.post(`/evolution/instances/${inbox.id}/logout`);
                          const { data } = await api.get<Inbox>(`/chats/inboxes/${inbox.id}`);
                          setInbox(data);
                        } catch {}
                      }}
                      className="px-4 py-1.5 text-xs font-semibold text-red-600 border border-red-200 rounded-full hover:bg-red-50 transition-colors"
                    >
                      Desconectar
                    </button>
                  </>
                )}
                {inbox.status === "disconnected" && (
                  <button
                    onClick={async () => {
                      try {
                        await api.post("/evolution/instances", { inboxId: inbox.id });
                        const { data } = await api.get<Inbox>(`/chats/inboxes/${inbox.id}`);
                        setInbox(data);
                        setShowEvolutionQr(true);
                      } catch {}
                    }}
                    className="px-4 py-1.5 text-xs font-semibold text-brand-600 border border-brand-200 rounded-full hover:bg-brand-50 transition-colors"
                  >
                    Conectar
                  </button>
                )}
              </div>
            </div>

            {inbox.status === "connected" && inbox.metadata?.evolutionInstanceName && (
              <div className="mt-4 pt-4 border-t border-border space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Instancia</span>
                  <span className="text-foreground font-mono">{inbox.metadata.evolutionInstanceName}</span>
                </div>
              </div>
            )}

            {(inbox.status === "pending" || showEvolutionQr) && (
              <div className="mt-4 pt-4 border-t border-border">
                <EvolutionQrConnect
                  inboxId={inbox.id}
                  onConnected={async () => {
                    setShowEvolutionQr(false);
                    const { data } = await api.get<Inbox>(`/chats/inboxes/${inbox.id}`);
                    setInbox(data);
                  }}
                />
              </div>
            )}
          </div>
          ) : (
          <div className="bg-card rounded-2xl border border-border p-6">
            <h2 className="text-sm font-extrabold text-foreground mb-4 tracking-tight">Estado de conexión</h2>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {inbox.status === "connected" ? (
                  <div className="flex items-center gap-2 text-green-600">
                    <Wifi className="h-4 w-4" />
                    <span className="text-sm font-medium">Conectada</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-red-500">
                    <WifiOff className="h-4 w-4" />
                    <span className="text-sm font-medium">Desconectada</span>
                  </div>
                )}
                {inbox.channelName && (
                  <span className="text-xs text-muted-foreground">· {inbox.channelName}</span>
                )}
              </div>
              {inbox.status === "connected" ? (
                <button
                  onClick={handleDisconnect}
                  className="px-4 py-1.5 text-xs font-semibold text-red-600 border border-red-200 rounded-full hover:bg-red-50 transition-colors"
                >
                  Desconectar
                </button>
              ) : (
                <button
                  onClick={handleConnect}
                  className="px-4 py-1.5 text-xs font-semibold text-brand-600 border border-brand-200 rounded-full hover:bg-brand-50 transition-colors"
                >
                  Conectar
                </button>
              )}
            </div>

            {inbox.status === "connected" && (
              <div className="mt-4 pt-4 border-t border-border space-y-2">
                {inbox.phoneNumberId && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Phone Number ID</span>
                    <span className="text-foreground font-mono">{inbox.phoneNumberId}</span>
                  </div>
                )}
                {inbox.wabaId && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">WABA ID</span>
                    <span className="text-foreground font-mono">{inbox.wabaId}</span>
                  </div>
                )}
                {inbox.pageId && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Page ID</span>
                    <span className="text-foreground font-mono">{inbox.pageId}</span>
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* Danger zone */}
          <div className="bg-card rounded-2xl border border-red-200 p-6">
            <h2 className="text-sm font-extrabold text-red-600 mb-2 tracking-tight">Zona de peligro</h2>
            <p className="text-xs text-muted-foreground mb-4">
              Eliminar este canal borrará todas las conversaciones y mensajes asociados. Esta acción no se puede deshacer.
            </p>
            {!showDeleteConfirm ? (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm rounded-full border border-red-200 text-red-600 hover:bg-red-50 font-semibold transition-colors"
              >
                <Trash2 className="h-4 w-4" />
                Eliminar canal
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  onClick={handleDelete}
                  className="px-4 py-2 text-sm rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold transition-colors"
                >
                  Sí, eliminar
                </button>
                <button
                  onClick={() => setShowDeleteConfirm(false)}
                  className="px-4 py-2 text-sm rounded-full text-muted-foreground hover:bg-muted font-semibold transition-colors"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
