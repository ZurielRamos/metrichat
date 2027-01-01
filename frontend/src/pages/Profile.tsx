import { useState } from "react";
import { useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Pencil, X, Upload, Eye, EyeOff, Mail, Key, Copy, Check, RefreshCw, AlertTriangle, Bell, Camera, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Pill, SectionCard, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import { SecurityCard } from "@/components/profile/SecurityCard";
import { SecurityActivity } from "@/components/profile/SecurityActivity";
import { AccountsCard, PlatformRoleCard, SupportAccessCard } from "@/components/profile/AccessCards";
import { PLATFORM_ROLE_LABELS, hasPlatformAccess } from "@/lib/platform";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { ConfirmModal } from "@/components/ConfirmModal";
import { ImageCropper } from "@/components/ImageCropper";
import { useAuth } from "@/context/AuthContext";
import axios from "axios";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

type EditField = "name" | "avatar" | "password" | null;

const NOTIFICATION_TYPES = [
  { key: "message_received", label: "Mensajes nuevos", description: "Cuando un contacto envía un mensaje" },
  { key: "campaign_completed", label: "Campaña finalizada", description: "Cuando una campaña termina de enviarse" },
  { key: "contact_assigned", label: "Contacto asignado", description: "Cuando te asignan un contacto" },
  { key: "note_created", label: "Notas en contactos", description: "Cuando agregan una nota a un contacto tuyo" },
];

function NotificationPreferences() {
  const { user, refreshUser } = useAuth();
  const [localPrefs, setLocalPrefs] = useState<Record<string, boolean>>(() => {
    return user?.notificationPreferences || {};
  });

  const isEnabled = (key: string) => localPrefs[key] !== false;

  const toggle = async (key: string) => {
    const newValue = !isEnabled(key);
    setLocalPrefs((prev) => ({ ...prev, [key]: newValue }));
    try {
      await api.patch("/auth/notification-preferences", { preferences: { [key]: newValue } });
      refreshUser();
    } catch {
      // Revert on error
      setLocalPrefs((prev) => ({ ...prev, [key]: !newValue }));
    }
  };

  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {NOTIFICATION_TYPES.map((item) => (
        <li key={item.key} className="flex items-center justify-between gap-4 px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{item.label}</p>
            <p className="text-xs text-muted-foreground">{item.description}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isEnabled(item.key)}
            aria-label={item.label}
            onClick={() => toggle(item.key)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${isEnabled(item.key) ? "bg-brand-600" : "bg-gray-300 dark:bg-gray-600"}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${isEnabled(item.key) ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Profile() {
  const { slug } = useParams();
  const { user, refreshUser } = useAuth();

  const [editField, setEditField] = useState<EditField>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Name edit
  const [editName, setEditName] = useState("");

  // Avatar edit
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [cropperFileName, setCropperFileName] = useState("");

  // Password edit
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);

  // API Token
  const [tokenVisible, setTokenVisible] = useState(false);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [showRegenerateModal, setShowRegenerateModal] = useState(false);

  const currentTenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);

  const initials = user?.name
    ?.split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() ?? "U";

  function openEdit(field: EditField) {
    setEditField(field);
    setError("");
    if (field === "name") setEditName(user?.name ?? "");
    if (field === "avatar") {
      setFilePreview(null);
      setSelectedFile(null);
    }
    if (field === "password") {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrentPwd(false);
      setShowNewPwd(false);
    }
  }

  function closeEdit() {
    setEditField(null);
    setError("");
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropperSrc(URL.createObjectURL(file));
    setCropperFileName(file.name);
    e.target.value = "";
  }

  function handleCropComplete(croppedFile: File) {
    setSelectedFile(croppedFile);
    setFilePreview(URL.createObjectURL(croppedFile));
    setCropperSrc(null);
    setCropperFileName("");
  }

  function handleCropCancel() {
    setCropperSrc(null);
    setCropperFileName("");
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    try {
      const formData = new FormData();

      if (editField === "name") {
        formData.append("name", editName.trim());
      } else if (editField === "avatar") {
        if (!selectedFile) return;
        formData.append("avatar", selectedFile);
      } else if (editField === "password") {
        if (newPassword !== confirmPassword) {
          setError("Las contraseñas no coinciden");
          setSaving(false);
          return;
        }
        if (newPassword.length < 6) {
          setError("La contraseña debe tener al menos 6 caracteres");
          setSaving(false);
          return;
        }
        formData.append("currentPassword", currentPassword);
        formData.append("newPassword", newPassword);
      }

      const { data } = await api.patch("/auth/profile", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (data.error) {
        setError(data.error);
        setSaving(false);
        return;
      }

      toast.success(
        editField === "name" ? "Nombre actualizado" :
        editField === "avatar" ? "Foto actualizada" :
        "Contraseña actualizada"
      );
      closeEdit();
      // Refresh user data in context without page reload
      await refreshUser();
    } catch (err: any) {
      setError(err.response?.data?.message ?? "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  function handleCopyToken() {
    if (user?.apiToken) {
      navigator.clipboard.writeText(user.apiToken);
      setTokenCopied(true);
      setTimeout(() => setTokenCopied(false), 2000);
    }
  }

  async function handleRegenerateToken() {
    setShowRegenerateModal(false);
    setRegenerating(true);
    try {
      await api.post("/auth/regenerate-api-token");
      await refreshUser();
      setTokenVisible(true);
    } catch {
      // silently fail
    } finally {
      setRegenerating(false);
    }
  }

  const isPlatform = hasPlatformAccess(user);
  const ownAccounts = user?.tenantRoles.filter((tr) => !tr.virtual) ?? [];

  const tokenCard = (
    <SectionCard
      icon={Key}
      title="Token de API"
      description={
        isPlatform
          ? "Da acceso a la API con tus permisos de plataforma y no pide la verificación en dos pasos. Úsalo solo en integraciones de confianza y regenéralo si lo compartiste."
          : "Para conectar otras herramientas con la API de tus cuentas. Trátalo como una contraseña: no lo compartas."
      }
    >
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted/30 py-2 pl-4 pr-2">
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
          {tokenVisible ? user?.apiToken : "••••••••••••••••••••••••••••••••"}
        </code>
        <button
          type="button"
          onClick={() => setTokenVisible(!tokenVisible)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title={tokenVisible ? "Ocultar" : "Mostrar"}
          aria-label={tokenVisible ? "Ocultar token" : "Mostrar token"}
        >
          {tokenVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={handleCopyToken}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Copiar"
          aria-label="Copiar token"
        >
          {tokenCopied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" /> Al regenerarlo, el token actual deja de funcionar.
        </p>
        <button type="button" onClick={() => setShowRegenerateModal(true)} disabled={regenerating} className={btnSecondary}>
          <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} />
          {regenerating ? "Regenerando..." : "Regenerar"}
        </button>
      </div>
    </SectionCard>
  );

  const notificationsCard = (
    <SectionCard icon={Bell} title="Notificaciones" description="Avisos de lo que pasa en tus cuentas. Los cambios se guardan solos.">
      <NotificationPreferences />
    </SectionCard>
  );

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Encabezado claro, como el resto de vistas */}
      <div className="shrink-0 px-1 pt-4 pb-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Mi perfil</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isPlatform ? "Tu identidad, tu rol en la plataforma y la seguridad de tu acceso." : "Tu información, tus cuentas, la seguridad de tu acceso y tus preferencias."}
        </p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1, ease: "easeOut" }}
        className="flex-1 min-h-0 overflow-auto py-4"
      >
        <div className="max-w-6xl space-y-6">
          {/* Identidad */}
          <section className="rounded-3xl border border-border bg-card p-6 shadow-sm">
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => openEdit("avatar")}
                aria-label="Cambiar foto"
                className="group relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-500 ring-4 ring-accent-100 transition dark:ring-accent-500/20"
              >
                {user?.avatarPath ? (
                  <img src={user.avatarPath.startsWith("http") ? user.avatarPath : `/${user.avatarPath}`} alt="Avatar" className="h-full w-full object-cover" />
                ) : (
                  <span className="text-3xl font-extrabold text-white">{initials}</span>
                )}
                <span className="absolute inset-0 flex items-center justify-center rounded-full bg-brand-900/50 opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="h-6 w-6 text-white" />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-2xl font-extrabold tracking-tight text-foreground">{user?.name}</p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                  <Mail className="h-3.5 w-3.5 shrink-0" /> {user?.email}
                  <span className="text-xs">· no se puede cambiar</span>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {isPlatform && user?.platformRole && <Pill tone="brand" icon={ShieldCheck}>{PLATFORM_ROLE_LABELS[user.platformRole]}</Pill>}
                  {currentTenant && !currentTenant.virtual && (
                    <Pill tone="neutral">
                      {tenantRoleLabel(currentTenant.role)} en {currentTenant.tenant.name}
                    </Pill>
                  )}
                  {currentTenant?.virtual && <Pill tone="info">Soporte en {currentTenant.tenant.name}</Pill>}
                  {isPlatform && user?.twoFactor?.required && (
                    <Pill tone={user.twoFactor.enabled && user.twoFactor.verified ? "success" : "warning"}>
                      {user.twoFactor.enabled ? (user.twoFactor.verified ? "Verificación en dos pasos activa" : "Sesión sin verificar") : "Verificación pendiente"}
                    </Pill>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => openEdit("avatar")} className={btnSecondary}>
                  <Camera className="h-3.5 w-3.5" /> Cambiar foto
                </button>
                <button type="button" onClick={() => openEdit("name")} className={btnSecondary}>
                  <Pencil className="h-3.5 w-3.5" /> Editar nombre
                </button>
              </div>
            </div>
          </section>

          {isPlatform ? (
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-6">
                <SecurityCard onChangePassword={() => openEdit("password")} />
                <PlatformRoleCard />
              </div>
              <div className="space-y-6">
                <SupportAccessCard />
                <SecurityActivity />
                {ownAccounts.length > 0 && notificationsCard}
                {tokenCard}
              </div>
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-2">
              <div className="space-y-6">
                <AccountsCard />
                <SecurityCard onChangePassword={() => openEdit("password")} />
                <SecurityActivity />
              </div>
              <div className="space-y-6">
                {notificationsCard}
                {tokenCard}
              </div>
            </div>
          )}
        </div>
      </motion.div>

      {/* Edit Modal */}
      <AnimatePresence>
        {editField && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-brand-900/60 z-50 backdrop-blur-sm"
              onClick={closeEdit}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
            >
              <div
                className="bg-card rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-border"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header */}
                <div className="px-6 pt-6 pb-4 border-b border-border flex items-center justify-between">
                  <h3 className="text-lg font-extrabold text-foreground tracking-tight">
                    {editField === "name" && "Editar nombre"}
                    {editField === "avatar" && "Cambiar avatar"}
                    {editField === "password" && "Cambiar contraseña"}
                  </h3>
                  <button onClick={closeEdit} className="text-muted-foreground hover:text-muted-foreground">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Body */}
                <div className="px-6 py-5">
                  {error && (
                    <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-2xl dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                      {error}
                    </div>
                  )}

                  {editField === "name" && (
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-1.5">
                        Nombre completo
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-4 py-2.5 border border-border rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none"
                        placeholder="Tu nombre"
                      />
                    </div>
                  )}

                  {editField === "avatar" && (
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-3">
                        Sube una foto de perfil (recomendado 256×256px)
                      </label>
                      <div className="border-2 border-dashed border-border rounded-2xl p-6 text-center">
                        {filePreview ? (
                          <img
                            src={filePreview}
                            alt="Preview"
                            className="mx-auto h-24 w-24 rounded-full object-cover mb-3"
                          />
                        ) : (
                          <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                        )}
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100 dark:bg-brand-700/30 dark:text-brand-100">
                          Seleccionar archivo
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleFileChange}
                            className="hidden"
                          />
                        </label>
                        {selectedFile && (
                          <p className="text-xs text-muted-foreground mt-2">{selectedFile.name}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {editField === "password" && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">
                          Contraseña actual
                        </label>
                        <div className="relative">
                          <input
                            type={showCurrentPwd ? "text" : "password"}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className="w-full px-4 py-2.5 border border-border rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none pr-10"
                            placeholder="••••••••"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
                          >
                            {showCurrentPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">
                          Nueva contraseña
                        </label>
                        <div className="relative">
                          <input
                            type={showNewPwd ? "text" : "password"}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="w-full px-4 py-2.5 border border-border rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none pr-10"
                            placeholder="Mínimo 6 caracteres"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPwd(!showNewPwd)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
                          >
                            {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">
                          Confirmar nueva contraseña
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full px-4 py-2.5 border border-border rounded-xl text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none"
                          placeholder="Repite la nueva contraseña"
                        />
                        {confirmPassword && newPassword !== confirmPassword && (
                          <p className="text-xs text-red-500 mt-1">Las contraseñas no coinciden</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
                  <button type="button" onClick={closeEdit} className={btnSecondary}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={
                      saving ||
                      (editField === "name" && !editName.trim()) ||
                      (editField === "avatar" && !selectedFile) ||
                      (editField === "password" && (!currentPassword || !newPassword || !confirmPassword || newPassword !== confirmPassword))
                    }
                    className={btnPrimary}
                  >
                    {saving ? "Guardando..." : "Guardar"}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Image Cropper */}
      <AnimatePresence>
        {cropperSrc && (
          <ImageCropper
            imageSrc={cropperSrc}
            fileName={cropperFileName}
            aspect={1}
            title="Recortar avatar"
            onCropComplete={handleCropComplete}
            onCancel={handleCropCancel}
          />
        )}
      </AnimatePresence>

      {/* Confirmación para regenerar el token */}
      <ConfirmModal
        open={showRegenerateModal}
        onClose={() => setShowRegenerateModal(false)}
        onConfirm={handleRegenerateToken}
        title="Regenerar token de API"
        description="El token actual deja de funcionar de inmediato: las integraciones que lo usen tendrán que actualizarse con el nuevo. Esta acción no se puede deshacer."
        confirmLabel="Sí, regenerar token"
        variant="danger"
        loading={regenerating}
      />
    </div>
  );
}
