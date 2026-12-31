import { useState, useEffect } from "react";
import { Loader2, Save, CheckCircle2, Activity, Shield, TrendingUp, Globe, Mail as MailIcon, MapPin, Building2, ExternalLink, Edit3, Camera, RefreshCw } from "lucide-react";
import { api } from "@/services/api";

export function WhatsAppStatusTab({ inboxId }: { inboxId: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ about: "", description: "", address: "", email: "", websites: "", vertical: "" });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [uploadingPicture, setUploadingPicture] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState("");
  const [showRegister, setShowRegister] = useState(false);
  const [registerPin, setRegisterPin] = useState("");
  const [registering, setRegistering] = useState(false);

  const fetchData = () => {
    setLoading(true);
    api.get("/chats/whatsapp/status", { params: { inboxId } })
      .then(({ data }) => setData(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, [inboxId]);

  const handleSaveProfile = async () => {
    setProfileSaving(true); setProfileError("");
    try {
      const payload: any = { inboxId };
      if (profileForm.about) payload.about = profileForm.about;
      if (profileForm.description) payload.description = profileForm.description;
      if (profileForm.address) payload.address = profileForm.address;
      if (profileForm.email) payload.email = profileForm.email;
      if (profileForm.websites) payload.websites = profileForm.websites.split(",").map((s: string) => s.trim()).filter(Boolean);
      await api.put("/chats/whatsapp/profile", payload);
      setEditingProfile(false);
      fetchData();
    } catch (err: any) {
      setProfileError(err.response?.data?.message || "Error al actualizar perfil");
    } finally { setProfileSaving(false); }
  };

  const handleUploadProfilePicture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPicture(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("inboxId", inboxId);
      const { data: uploadResult } = await api.post("/chats/whatsapp/profile/upload-picture", formData);
      await api.put("/chats/whatsapp/profile", { inboxId, profile_picture_handle: uploadResult.handle });
      fetchData();
    } catch (err: any) {
      setProfileError(err.response?.data?.message || "Error al subir imagen");
    } finally { setUploadingPicture(false); }
  };

  const handleSyncPhone = async () => {
    setSyncing(true); setSyncResult("");
    try {
      const { data: result } = await api.post("/chats/whatsapp/sync-phone", { inboxId });
      setSyncResult(`Sincronizado: ${result.displayPhoneNumber || result.phoneNumberId} — ${result.verifiedName || "OK"}`);
      fetchData();
    } catch (err: any) {
      setSyncResult(err.response?.data?.message || "Error al sincronizar");
    } finally { setSyncing(false); }
  };

  const handleRegisterPhone = async () => {
    if (!registerPin || registerPin.length !== 6) return;
    setRegistering(true);
    try {
      await api.post("/chats/whatsapp/register-phone", { inboxId, pin: registerPin });
      setShowRegister(false);
      setRegisterPin("");
      fetchData();
    } catch (err: any) {
      setSyncResult(err.response?.data?.message || "Error al registrar");
    } finally { setRegistering(false); }
  };

  if (loading) return <div className="flex-1 flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!data) return <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">No se pudo obtener el estado</div>;

  const phone = data.phoneNumber || {};
  const profile = data.businessProfile || {};
  const waba = data.waba || {};

  const qualityColor = phone.quality_rating === "GREEN" ? "text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/25" : phone.quality_rating === "YELLOW" ? "text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-500/10 border-yellow-200 dark:border-yellow-500/25" : phone.quality_rating === "RED" ? "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/25" : "text-muted-foreground bg-muted border-border";
  const qualityLabel = phone.quality_rating === "GREEN" ? "Alta" : phone.quality_rating === "YELLOW" ? "Media" : phone.quality_rating === "RED" ? "Baja" : phone.quality_rating || "No disponible";

  const tierLabels: Record<string, string> = {
    TIER_50: "50 conversaciones/día",
    TIER_250: "250 conversaciones/día",
    TIER_1K: "1,000 conversaciones/día",
    TIER_10K: "10,000 conversaciones/día",
    TIER_100K: "100,000 conversaciones/día",
    TIER_UNLIMITED: "Sin límite",
  };

  const nameStatusLabels: Record<string, { label: string; color: string }> = {
    APPROVED: { label: "Aprobado", color: "text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-500/10" },
    AVAILABLE_WITHOUT_REVIEW: { label: "Disponible", color: "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/10" },
    DECLINED: { label: "Rechazado", color: "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/10" },
    EXPIRED: { label: "Expirado", color: "text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-500/10" },
    PENDING_REVIEW: { label: "En revisión", color: "text-yellow-700 dark:text-yellow-300 bg-yellow-50 dark:bg-yellow-500/10" },
    NONE: { label: "Sin nombre", color: "text-foreground bg-muted" },
  };

  const verificationLabels: Record<string, { label: string; color: string }> = {
    verified: { label: "Verificado", color: "text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-500/10" },
    not_verified: { label: "No verificado", color: "text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-500/10" },
  };

  return (
    <div className="flex-1 overflow-y-auto p-5">
      <div className="max-w-2xl space-y-5">
        {/* Profile card — unified with editing */}
        <div className="bg-card rounded-2xl border border-border p-5">
          <div className="flex items-center justify-between mb-4">
            <h4 className="text-sm font-semibold text-foreground">Perfil de negocio</h4>
            {!editingProfile ? (
              <button onClick={() => { setEditingProfile(true); setProfileForm({ about: profile?.about || "", description: profile?.description || "", address: profile?.address || "", email: profile?.email || "", websites: profile?.websites?.join(", ") || "", vertical: profile?.vertical || "" }); }} className="flex items-center gap-1 text-xs text-brand-600 dark:text-brand-300 hover:text-brand-700 dark:hover:text-brand-200 font-medium">
                <Edit3 className="h-3 w-3" /> Editar perfil
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button onClick={() => setEditingProfile(false)} className="text-xs text-muted-foreground hover:text-foreground">Cancelar</button>
                <button onClick={handleSaveProfile} disabled={profileSaving} className="flex items-center gap-1 text-xs px-4 py-1 rounded-full disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
                  {profileSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} Guardar
                </button>
              </div>
            )}
          </div>

          {/* Avatar + Name + Number */}
          <div className="flex items-start gap-4 mb-4 pb-4 border-b border-border">
            <div className="relative group">
              {profile?.profile_picture_url ? (
                <img src={profile.profile_picture_url} alt="Perfil" className="h-16 w-16 rounded-full object-cover border-2 border-border" />
              ) : (
                <div className="h-16 w-16 rounded-full bg-green-100 dark:bg-green-500/15 flex items-center justify-center border-2 border-green-200 dark:border-green-500/30">
                  <Building2 className="h-7 w-7 text-green-600 dark:text-green-400" />
                </div>
              )}
              <label className="absolute inset-0 rounded-full bg-brand-900/50 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition-opacity">
                {uploadingPicture ? <Loader2 className="h-4 w-4 animate-spin text-white" /> : <Camera className="h-4 w-4 text-white" />}
                <input type="file" className="hidden" accept="image/jpeg,image/png" onChange={handleUploadProfilePicture} />
              </label>
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-extrabold text-foreground tracking-tight">{phone.verified_name || "Sin nombre verificado"}</h3>
              <p className="text-sm text-muted-foreground mt-0.5">{phone.display_phone_number || "—"}</p>
              <div className="flex items-center gap-2 mt-2">
                {phone.is_official_business_account && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 font-medium">
                    <CheckCircle2 className="h-3 w-3" /> Cuenta oficial
                  </span>
                )}
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${phone.status === "CONNECTED" ? "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300" : phone.status === "PENDING" ? "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300"}`}>
                  {phone.status || "Desconocido"}
                </span>
              </div>
              {phone.status === "PENDING" && (
                <div className="mt-2">
                  {!showRegister ? (
                    <button onClick={() => setShowRegister(true)} className="text-xs text-brand-600 dark:text-brand-300 hover:text-brand-700 dark:hover:text-brand-200 font-medium">
                      Registrar número para Cloud API
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 mt-1">
                      <input type="text" value={registerPin} onChange={(e) => setRegisterPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="PIN de 6 dígitos" maxLength={6} className="w-32 px-2.5 py-1.5 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                      <button onClick={handleRegisterPhone} disabled={registering || registerPin.length !== 6} className="px-4 py-1.5 rounded-full text-xs disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
                        {registering ? "Registrando..." : "Registrar"}
                      </button>
                      <button onClick={() => setShowRegister(false)} className="text-xs text-muted-foreground hover:text-foreground">Cancelar</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Editable profile fields */}
          {editingProfile ? (
            <div className="space-y-3">
              <div>
                <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Acerca de</label>
                <input type="text" value={profileForm.about} onChange={(e) => setProfileForm({ ...profileForm, about: e.target.value })} placeholder="Breve descripción de tu negocio" maxLength={139} className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Descripción</label>
                <textarea value={profileForm.description} onChange={(e) => setProfileForm({ ...profileForm, description: e.target.value })} placeholder="Descripción detallada del negocio" maxLength={512} rows={3} className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Dirección</label>
                  <input type="text" value={profileForm.address} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} placeholder="Dirección del negocio" className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
                <div>
                  <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Email</label>
                  <input type="email" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} placeholder="contacto@empresa.com" className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                </div>
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Sitios web (separados por coma)</label>
                <input type="text" value={profileForm.websites} onChange={(e) => setProfileForm({ ...profileForm, websites: e.target.value })} placeholder="https://tusitio.com, https://otro.com" className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              {profileError && <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 px-3 py-2 rounded-lg">{profileError}</p>}
            </div>
          ) : (
            <div className="space-y-2.5">
              {profile?.about && <div><p className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5">Acerca de</p><p className="text-sm text-foreground">{profile.about}</p></div>}
              {profile?.description && <div><p className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5">Descripción</p><p className="text-sm text-foreground">{profile.description}</p></div>}
              {profile?.address && <div className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-muted-foreground" /><span className="text-sm text-foreground">{profile.address}</span></div>}
              {profile?.email && <div className="flex items-center gap-2"><MailIcon className="h-3.5 w-3.5 text-muted-foreground" /><span className="text-sm text-foreground">{profile.email}</span></div>}
              {profile?.websites?.length > 0 && <div className="flex items-start gap-2"><Globe className="h-3.5 w-3.5 text-muted-foreground mt-0.5" /><div className="space-y-0.5">{profile.websites.map((url: string, i: number) => <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm text-brand-600 dark:text-brand-300 hover:underline">{url} <ExternalLink className="h-3 w-3" /></a>)}</div></div>}
              {!profile?.about && !profile?.description && !profile?.address && !profile?.email && !profile?.websites?.length && <p className="text-xs text-muted-foreground italic">Sin información de perfil. Haz clic en "Editar perfil" para configurar.</p>}
            </div>
          )}
        </div>

        {/* Quality & Limits */}
        <div className="grid grid-cols-2 gap-4">
          <div className={`rounded-2xl border p-4 ${qualityColor}`}>
            <div className="flex items-center gap-2 mb-1">
              <Activity className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase">Calidad</span>
            </div>
            <p className="text-lg font-bold">{qualityLabel}</p>
            <p className="text-[10px] opacity-70 mt-0.5">Calificación del número</p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs font-semibold text-muted-foreground uppercase">Tier de mensajes</span>
            </div>
            <p className="text-lg font-bold text-foreground">{tierLabels[phone.messaging_limit_tier] || phone.messaging_limit_tier || "No disponible"}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Límite de conversaciones iniciadas por negocio</p>
          </div>
        </div>

        {/* Verification & Name status */}
        <div className="bg-card rounded-2xl border border-border p-5">
          <h4 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-muted-foreground" /> Verificación
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Estado del nombre</p>
              {phone.name_status ? (
                <span className={`text-xs px-2 py-1 rounded font-medium ${nameStatusLabels[phone.name_status]?.color || "bg-muted text-foreground"}`}>
                  {nameStatusLabels[phone.name_status]?.label || phone.name_status}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">No disponible</span>
              )}
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Verificación de código</p>
              <span className={`text-xs px-2 py-1 rounded font-medium ${phone.code_verification_status === "VERIFIED" ? "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300" : "bg-muted text-foreground"}`}>
                {phone.code_verification_status === "VERIFIED" ? "Verificado" : phone.code_verification_status || "No disponible"}
              </span>
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Verificación de negocio</p>
              {waba.business_verification_status ? (
                <span className={`text-xs px-2 py-1 rounded font-medium ${verificationLabels[waba.business_verification_status]?.color || "bg-muted text-foreground"}`}>
                  {verificationLabels[waba.business_verification_status]?.label || waba.business_verification_status}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">No disponible</span>
              )}
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground uppercase font-medium mb-1">Revisión de cuenta</p>
              <span className={`text-xs px-2 py-1 rounded font-medium ${waba.account_review_status === "APPROVED" ? "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300" : "bg-muted text-foreground"}`}>
                {waba.account_review_status || "No disponible"}
              </span>
            </div>
          </div>
        </div>

        {/* WABA details */}
        {waba.name && (
          <div className="bg-card rounded-2xl border border-border p-5">
            <h4 className="text-sm font-semibold text-foreground mb-3">Cuenta de WhatsApp Business (WABA)</h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Nombre</span>
                <span className="text-foreground font-medium">{waba.name}</span>
              </div>
              {waba.currency && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Moneda</span>
                  <span className="text-foreground">{waba.currency}</span>
                </div>
              )}
              {waba.ownership_type && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tipo de propiedad</span>
                  <span className="text-foreground">{waba.ownership_type}</span>
                </div>
              )}
              {waba.message_template_namespace && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Namespace de plantillas</span>
                  <span className="text-foreground font-mono text-xs">{waba.message_template_namespace}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* IDs técnicos */}
        <div className="bg-muted rounded-2xl border border-border p-4">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-[10px] text-muted-foreground uppercase font-semibold">IDs técnicos</h4>
            <button onClick={handleSyncPhone} disabled={syncing} className="flex items-center gap-1 text-[11px] text-brand-600 dark:text-brand-300 hover:text-brand-700 dark:hover:text-brand-200 font-medium disabled:opacity-50">
              {syncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              Sincronizar
            </button>
          </div>
          {syncResult && <p className="text-[10px] text-green-600 dark:text-green-400 mb-2">{syncResult}</p>}
          <div className="space-y-1 text-xs font-mono">
            {data.phoneNumberId && <div className="flex justify-between"><span className="text-muted-foreground">Phone Number ID</span><span className="text-foreground">{data.phoneNumberId}</span></div>}
            {data.wabaId && <div className="flex justify-between"><span className="text-muted-foreground">WABA ID</span><span className="text-foreground">{data.wabaId}</span></div>}
            {phone.platform_type && <div className="flex justify-between"><span className="text-muted-foreground">Plataforma</span><span className="text-foreground">{phone.platform_type}</span></div>}
            {phone.account_mode && <div className="flex justify-between"><span className="text-muted-foreground">Modo de cuenta</span><span className="text-foreground">{phone.account_mode}</span></div>}
          </div>
        </div>
      </div>
    </div>
  );
}
