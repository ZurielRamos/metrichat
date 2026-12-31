import { useState, useEffect } from "react";
import { Loader2, Save, CheckCircle2, Activity, Shield, TrendingUp, Globe, Mail as MailIcon, MapPin, Building2, ExternalLink, Edit3, Camera, RefreshCw } from "lucide-react";
import { api } from "@/services/api";
import { DetailBody, FieldLabel, KeyValueList, Pill, SectionCard, StatTile, btnGhost, btnPrimary, inputBase, type Tone } from "@/components/ui/module-ui";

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

  if (loading) return <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-brand-500" /></div>;
  if (!data) return <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">No se pudo obtener el estado del número.</div>;
  const phone = data.phoneNumber || {};
  const profile = data.businessProfile || {};
  const waba = data.waba || {};
  const quality: { label: string; tone: Tone } =
    phone.quality_rating === "GREEN" ? { label: "Alta", tone: "success" }
    : phone.quality_rating === "YELLOW" ? { label: "Media", tone: "warning" }
    : phone.quality_rating === "RED" ? { label: "Baja", tone: "danger" }
    : { label: phone.quality_rating || "No disponible", tone: "neutral" };
  const tierLabels: Record<string, string> = {
    TIER_50: "50 conversaciones al día",
    TIER_250: "250 conversaciones al día",
    TIER_1K: "1.000 conversaciones al día",
    TIER_10K: "10.000 conversaciones al día",
    TIER_100K: "100.000 conversaciones al día",
    TIER_UNLIMITED: "Sin límite",
  };
  // Estados que devuelve Meta, en español y con su color.
  const STATUS: Record<string, { label: string; tone: Tone }> = {
    CONNECTED: { label: "Conectado", tone: "success" },
    PENDING: { label: "Pendiente", tone: "warning" },
    DISCONNECTED: { label: "Desconectado", tone: "danger" },
    FLAGGED: { label: "Marcado", tone: "danger" },
    RESTRICTED: { label: "Restringido", tone: "danger" },
    BANNED: { label: "Bloqueado", tone: "danger" },
    APPROVED: { label: "Aprobado", tone: "success" },
    AVAILABLE_WITHOUT_REVIEW: { label: "Disponible", tone: "info" },
    DECLINED: { label: "Rechazado", tone: "danger" },
    REJECTED: { label: "Rechazado", tone: "danger" },
    EXPIRED: { label: "Vencido", tone: "warning" },
    PENDING_REVIEW: { label: "En revisión", tone: "warning" },
    VERIFIED: { label: "Verificado", tone: "success" },
    NOT_VERIFIED: { label: "No verificado", tone: "warning" },
    verified: { label: "Verificado", tone: "success" },
    not_verified: { label: "No verificado", tone: "warning" },
    pending: { label: "Pendiente", tone: "warning" },
    NONE: { label: "Sin nombre", tone: "neutral" },
  };
  const status = (v: string | undefined) => (v ? <Pill tone={STATUS[v]?.tone ?? "neutral"}>{STATUS[v]?.label ?? v}</Pill> : <span className="text-sm text-muted-foreground">No disponible</span>);
  const OTHER: Record<string, string> = { CLIENT_OWNED: "Propia", ON_BEHALF_OF: "En nombre de un socio", SELF: "Propia", CLOUD_API: "Cloud API", ON_PREMISE: "On-premise", LIVE: "En producción", SANDBOX: "Pruebas" };
  const human = (v: string | undefined) => (v ? OTHER[v] ?? v : "—");
  const hasProfileInfo = profile?.about || profile?.description || profile?.address || profile?.email || profile?.websites?.length;

  return (
    <DetailBody>
      {/* Perfil de negocio */}
      <SectionCard
        title="Perfil de negocio"
        icon={Building2}
        action={
          !editingProfile ? (
            <button
              type="button"
              onClick={() => { setEditingProfile(true); setProfileForm({ about: profile?.about || "", description: profile?.description || "", address: profile?.address || "", email: profile?.email || "", websites: profile?.websites?.join(", ") || "", vertical: profile?.vertical || "" }); }}
              className={btnGhost}
            >
              <Edit3 className="h-3.5 w-3.5" /> Editar perfil
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setEditingProfile(false)} className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">Cancelar</button>
              <button type="button" onClick={handleSaveProfile} disabled={profileSaving} className={btnPrimary}>
                {profileSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
              </button>
            </div>
          )
        }
      >
        <div className="flex items-center gap-4 rounded-2xl bg-muted/50 p-4">
          <div className="group relative shrink-0">
            {profile?.profile_picture_url ? (
              <img src={profile.profile_picture_url} alt="Perfil" className="h-16 w-16 rounded-full border-2 border-card object-cover shadow-sm" />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-500/15">
                <Building2 className="h-7 w-7 text-green-600 dark:text-green-400" />
              </div>
            )}
            <label className="absolute inset-0 flex cursor-pointer items-center justify-center rounded-full bg-brand-900/50 opacity-0 transition-opacity group-hover:opacity-100" title="Cambiar foto">
              {uploadingPicture ? <Loader2 className="h-4 w-4 animate-spin text-white" /> : <Camera className="h-4 w-4 text-white" />}
              <input type="file" className="hidden" accept="image/jpeg,image/png" onChange={handleUploadProfilePicture} />
            </label>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-extrabold tracking-tight text-foreground">{phone.verified_name || "Sin nombre verificado"}</p>
            <p className="text-sm text-muted-foreground">{phone.display_phone_number || "—"}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {status(phone.status)}
              {phone.is_official_business_account && <Pill tone="info" icon={CheckCircle2}>Cuenta oficial</Pill>}
            </div>
            {phone.status === "PENDING" && (
              <div className="mt-3">
                {!showRegister ? (
                  <button type="button" onClick={() => setShowRegister(true)} className={btnGhost}>Registrar número para Cloud API</button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="text" value={registerPin} onChange={(e) => setRegisterPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="PIN de 6 dígitos" maxLength={6} className={`${inputBase} w-40`} />
                    <button type="button" onClick={handleRegisterPhone} disabled={registering || registerPin.length !== 6} className={btnPrimary}>{registering ? "Registrando..." : "Registrar"}</button>
                    <button type="button" onClick={() => setShowRegister(false)} className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted">Cancelar</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {editingProfile ? (
          <div className="mt-5 space-y-4">
            <div>
              <FieldLabel>Acerca de</FieldLabel>
              <input type="text" value={profileForm.about} onChange={(e) => setProfileForm({ ...profileForm, about: e.target.value })} placeholder="Breve descripción de tu negocio" maxLength={139} className={inputBase} />
            </div>
            <div>
              <FieldLabel>Descripción</FieldLabel>
              <textarea value={profileForm.description} onChange={(e) => setProfileForm({ ...profileForm, description: e.target.value })} placeholder="Descripción detallada del negocio" maxLength={512} rows={3} className={`${inputBase} resize-none`} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel>Dirección</FieldLabel>
                <input type="text" value={profileForm.address} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} placeholder="Dirección del negocio" className={inputBase} />
              </div>
              <div>
                <FieldLabel>Email</FieldLabel>
                <input type="email" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} placeholder="contacto@empresa.com" className={inputBase} />
              </div>
            </div>
            <div>
              <FieldLabel>Sitios web (separados por coma)</FieldLabel>
              <input type="text" value={profileForm.websites} onChange={(e) => setProfileForm({ ...profileForm, websites: e.target.value })} placeholder="https://tusitio.com, https://otro.com" className={inputBase} />
            </div>
            {profileError && <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{profileError}</p>}
          </div>
        ) : hasProfileInfo ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {profile?.about && <div className="sm:col-span-2"><FieldLabel>Acerca de</FieldLabel><p className="text-sm text-foreground">{profile.about}</p></div>}
            {profile?.description && <div className="sm:col-span-2"><FieldLabel>Descripción</FieldLabel><p className="text-sm text-foreground">{profile.description}</p></div>}
            {profile?.address && <div><FieldLabel>Dirección</FieldLabel><p className="flex items-center gap-1.5 text-sm text-foreground"><MapPin className="h-3.5 w-3.5 text-accent-600" />{profile.address}</p></div>}
            {profile?.email && <div><FieldLabel>Email</FieldLabel><p className="flex items-center gap-1.5 text-sm text-foreground"><MailIcon className="h-3.5 w-3.5 text-accent-600" />{profile.email}</p></div>}
            {profile?.websites?.length > 0 && (
              <div className="sm:col-span-2">
                <FieldLabel>Sitios web</FieldLabel>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {profile.websites.map((url: string, i: number) => (
                    <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-200">
                      <Globe className="h-3.5 w-3.5" /> {url} <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">Sin información de perfil. Usa "Editar perfil" para completarla.</p>
        )}
      </SectionCard>

      {/* Calidad y límite */}
      <div className="grid gap-4 sm:grid-cols-2">
        <StatTile label="Calidad del número" value={quality.label} hint="Calificación que da Meta a tus envíos" icon={Activity} tone={quality.tone} />
        <StatTile label="Límite de mensajes" value={tierLabels[phone.messaging_limit_tier] || phone.messaging_limit_tier || "No disponible"} hint="Conversaciones iniciadas por el negocio" icon={TrendingUp} />
      </div>

      {/* Verificación */}
      <SectionCard title="Verificación" icon={Shield}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><FieldLabel>Estado del nombre</FieldLabel>{status(phone.name_status)}</div>
          <div><FieldLabel>Verificación de código</FieldLabel>{status(phone.code_verification_status)}</div>
          <div><FieldLabel>Verificación del negocio</FieldLabel>{status(waba.business_verification_status)}</div>
          <div><FieldLabel>Revisión de la cuenta</FieldLabel>{status(waba.account_review_status)}</div>
        </div>
      </SectionCard>

      {/* Cuenta de WhatsApp Business */}
      {waba.name && (
        <SectionCard title="Cuenta de WhatsApp Business" description="La cuenta (WABA) a la que pertenece este número." icon={Building2}>
          <KeyValueList
            items={[
              { label: "Nombre", value: waba.name },
              ...(waba.currency ? [{ label: "Moneda", value: waba.currency }] : []),
              ...(waba.ownership_type ? [{ label: "Propiedad", value: human(waba.ownership_type) }] : []),
              ...(waba.message_template_namespace ? [{ label: "Namespace de plantillas", value: waba.message_template_namespace, mono: true }] : []),
            ]}
          />
        </SectionCard>
      )}

      {/* Datos técnicos */}
      <SectionCard
        title="Datos técnicos"
        description="Identificadores de Meta, útiles para soporte."
        icon={RefreshCw}
        action={
          <button type="button" onClick={handleSyncPhone} disabled={syncing} className={btnGhost}>
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Sincronizar
          </button>
        }
      >
        {syncResult && <p className="mb-3 rounded-xl bg-green-50 px-3 py-2 text-xs text-green-700 dark:bg-green-500/10 dark:text-green-300">{syncResult}</p>}
        <KeyValueList
          items={[
            ...(data.phoneNumberId ? [{ label: "Phone Number ID", value: data.phoneNumberId, mono: true }] : []),
            ...(data.wabaId ? [{ label: "WABA ID", value: data.wabaId, mono: true }] : []),
            ...(phone.platform_type ? [{ label: "Plataforma", value: human(phone.platform_type) }] : []),
            ...(phone.account_mode ? [{ label: "Modo de la cuenta", value: human(phone.account_mode) }] : []),
          ]}
        />
      </SectionCard>
    </DetailBody>
  );
}
