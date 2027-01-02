import { NumberField } from "@/components/ui/number-field";
import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  Plus,
  X,
  Upload,
  Loader2,
  CheckCircle2,
  XCircle,
  Power,
  Trash2,
  Coins,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { btnPrimary, FilterChips, Pill, SearchInput, StatTile } from "@/components/ui/module-ui";
import { ConfirmModal } from "@/components/ConfirmModal";
import { ImageCropper } from "@/components/ImageCropper";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";

interface Tenant {
  id: string;
  name: string;
  slug: string;
  iconPath: string | null;
  isActive: boolean;
  isDev: boolean;
  maxAgents: number;
  createdAt: string;
}

export function AdminAccounts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    ownerEmail: "",
    ownerName: "",
    maxAgents: 5,
    isDev: false,
    monthlyCredits: 0,
    rollover: false,
  });
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconPreview, setIconPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nameStatus, setNameStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [cropperFileName, setCropperFileName] = useState("");
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; tenant: Tenant } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const [rechargeAmount, setRechargeAmount] = useState(0);
  const [rechargeModalTenant, setRechargeModalTenant] = useState<Tenant | null>(null);
  const [rechargeLoading, setRechargeLoading] = useState(false);
  const [rechargeValue, setRechargeValue] = useState(0);
  const [rechargeBalance, setRechargeBalance] = useState<number | null>(null);
  const [deleteTenant, setDeleteTenant] = useState<Tenant | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const fetchTenants = () => {
    api.get<Tenant[]>("/tenants").then(({ data }) => setTenants(data)).catch(() => {});
  };

  useEffect(() => { fetchTenants(); }, []);

  // Close context menu on click outside
  useEffect(() => {
    if (!contextMenu) return;
    function handleClick(e: MouseEvent) {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [contextMenu]);

  const handleContextMenu = (e: React.MouseEvent, tenant: Tenant) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, tenant });
  };

  const handleToggleActive = async (tenant: Tenant) => {
    setContextMenu(null);
    try {
      await api.put(`/tenants/${tenant.id}`, { isActive: !tenant.isActive });
      fetchTenants();
    } catch {}
  };

  const handleDeleteTenant = async (tenant: Tenant) => {
    setContextMenu(null);
    setDeleteTenant(tenant);
  };

  const confirmDeleteTenant = async () => {
    if (!deleteTenant) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/tenants/${deleteTenant.id}`);
      fetchTenants();
      setDeleteTenant(null);
    } catch {}
    setDeleteLoading(false);
  };

  const openRechargeModal = async (tenant: Tenant) => {
    setContextMenu(null);
    setRechargeModalTenant(tenant);
    setRechargeValue(0);
    setRechargeBalance(null);
    try {
      const { data } = await api.get(`/tenants/${tenant.id}/billing/balance`);
      setRechargeBalance(data.available);
    } catch {
      setRechargeBalance(null);
    }
  };

  const handleRecharge = async () => {
    if (!rechargeModalTenant || rechargeValue < 1) return;
    setRechargeLoading(true);
    try {
      await api.post(`/tenants/${rechargeModalTenant.id}/billing/recharge`, {
        amount: rechargeValue,
      });
      setRechargeModalTenant(null);
    } catch {} finally {
      setRechargeLoading(false);
    }
  };

  const filteredTenants = tenants.filter(
    (t) =>
      t.name.toLowerCase().includes(search.toLowerCase()) ||
      t.slug.toLowerCase().includes(search.toLowerCase())
  );

  const generateSlug = (name: string) =>
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

  const checkNameAvailability = async () => {
    const slug = generateSlug(form.name);
    if (!slug) {
      setNameStatus("idle");
      return;
    }
    setNameStatus("checking");
    try {
      const { data } = await api.get<{ available: boolean }>(`/tenants/check-slug/${slug}`);
      setNameStatus(data.available ? "available" : "taken");
    } catch {
      setNameStatus("idle");
    }
  };

  const handleIconChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCropperSrc(URL.createObjectURL(file));
      setCropperFileName(file.name);
    }
    e.target.value = "";
  };

  const handleCropComplete = (croppedFile: File) => {
    setIconFile(croppedFile);
    setIconPreview(URL.createObjectURL(croppedFile));
    setCropperSrc(null);
    setCropperFileName("");
  };

  const handleCropCancel = () => {
    setCropperSrc(null);
    setCropperFileName("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nameStatus === "taken") return;
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("name", form.name);
      formData.append("slug", generateSlug(form.name));
      if (iconFile) formData.append("icon", iconFile);
      // Config fields
      formData.append("maxAgents", String(form.maxAgents));
      formData.append("isDev", String(form.isDev));
      // Owner
      if (form.ownerEmail.trim()) {
        formData.append("ownerEmail", form.ownerEmail.trim());
        if (form.ownerName.trim()) formData.append("ownerName", form.ownerName.trim());
      }
      // Billing plan
      formData.append("planType", "monthly");
      formData.append("monthlyCredits", String(form.monthlyCredits));
      formData.append("rollover", String(form.rollover));

      await api.post("/tenants", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setShowForm(false);
      resetForm();
      fetchTenants();
    } catch {
      // handle error
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({
      name: "",
      ownerEmail: "",
      ownerName: "",
      maxAgents: 5,
      isDev: false,
      monthlyCredits: 0,
      rollover: false,
    });
    setIconFile(null);
    setIconPreview(null);
    setNameStatus("idle");
    setCropperSrc(null);
    setCropperFileName("");
  };

  const getFileUrl = (path: string | null) => {
    if (!path) return null;
    if (path.startsWith('http')) return path;
    return `/${path}`;
  };

  const activeCount = tenants.filter((t) => t.isActive).length;
  const inactiveCount = tenants.length - activeCount;
  const visibleTenants = filteredTenants.filter((t) =>
    statusFilter === "all" ? true : statusFilter === "active" ? t.isActive : !t.isActive,
  );

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Cuentas</h1>
            <p className="mt-1 text-sm text-muted-foreground">Organizaciones de la plataforma, su estado y sus créditos.</p>
          </div>
          <button type="button" onClick={() => setShowForm(true)} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            Nueva cuenta
          </button>
        </div>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' }} className="min-h-0 flex-1 overflow-auto py-4">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <StatTile icon={Building2} label="Cuentas" value={tenants.length.toLocaleString("es-CO")} />
            <StatTile icon={CheckCircle2} label="Activas" value={activeCount.toLocaleString("es-CO")} tone={activeCount ? "success" : "neutral"} />
            <StatTile icon={XCircle} label="Inactivas" value={inactiveCount.toLocaleString("es-CO")} tone={inactiveCount ? "danger" : "neutral"} />
          </div>

          <div className="max-w-md">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nombre o identificador" />
          </div>

          <FilterChips<"all" | "active" | "inactive">
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "all", label: "Todas" },
              { value: "active", label: "Activas" },
              { value: "inactive", label: "Inactivas" },
            ]}
          />

          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
            {visibleTenants.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                  <Building2 className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-bold text-foreground">
                  {tenants.length === 0 ? "Sin cuentas registradas" : "Ninguna cuenta coincide"}
                </p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  {tenants.length === 0
                    ? "Aún no hay cuentas creadas. Crea la primera cuenta para comenzar a gestionar organizaciones."
                    : "Prueba con otra búsqueda o filtro."}
                </p>
                {tenants.length === 0 && (
                  <button type="button" onClick={() => setShowForm(true)} className={`${btnPrimary} mt-5`}>
                    <Plus className="h-4 w-4" />
                    Crear primera cuenta
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      <th className="px-5 py-3">Cuenta</th>
                      <th className="px-5 py-3">Máx. agentes</th>
                      <th className="px-5 py-3">Creada</th>
                      <th className="px-5 py-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTenants.map((tenant) => (
                      <tr
                        key={tenant.id}
                        onClick={() => navigate(`/admin/accounts/${tenant.id}`)}
                        onContextMenu={(e) => handleContextMenu(e, tenant)}
                        className="cursor-pointer select-none border-b border-border transition-colors last:border-0 hover:bg-muted/40"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            {tenant.iconPath ? (
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-800 p-1.5">
                                <img src={getFileUrl(tenant.iconPath)!} alt="" className="h-full w-full rounded-full object-cover" />
                              </span>
                            ) : (
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100">
                                {tenant.name.charAt(0).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">{tenant.name}</p>
                              <p className="truncate text-xs text-muted-foreground">/{tenant.slug}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-muted-foreground">{tenant.maxAgents}</td>
                        <td className="px-5 py-3.5 text-xs text-muted-foreground">
                          {tenant.createdAt ? new Date(tenant.createdAt).toLocaleDateString("es-CO") : "—"}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <Pill tone={tenant.isActive ? "success" : "danger"}>{tenant.isActive ? "Activa" : "Inactiva"}</Pill>
                            {tenant.isDev && <Pill tone="info">Desarrollo</Pill>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Context Menu */}
        {contextMenu && (
          <div
            ref={contextMenuRef}
            className="fixed z-50 w-48 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-1.5 animate-in fade-in zoom-in-95 duration-100"
            style={{ top: contextMenu.y, left: contextMenu.x }}
          >
            <button
              onClick={() => openRechargeModal(contextMenu.tenant)}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors rounded-xl"
            >
              <Coins className="h-4 w-4 text-muted-foreground" />
              Cargar créditos
            </button>
            <button
              onClick={() => handleToggleActive(contextMenu.tenant)}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors rounded-xl"
            >
              <Power className="h-4 w-4 text-muted-foreground" />
              {contextMenu.tenant.isActive ? "Desactivar" : "Activar"}
            </button>
            <div className="border-t border-border my-1.5" />
            <button
              onClick={() => handleDeleteTenant(contextMenu.tenant)}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 transition-colors rounded-xl"
            >
              <Trash2 className="h-4 w-4 text-red-400" />
              Eliminar
            </button>
          </div>
        )}

        {/* Create Form Modal */}
        <AnimatePresence>
          {showForm && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-brand-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
              onClick={() => { setShowForm(false); resetForm(); }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
                transition={{ type: "spring", stiffness: 380, damping: 30, mass: 0.8 }}
                className="rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-border bg-popover shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between p-6 border-b border-border">
                  <div>
                    <h2 className="text-lg font-extrabold text-foreground tracking-tight">Nueva Cuenta</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">Configura una nueva cuenta para una organización</p>
                  </div>
                  <button
                    onClick={() => { setShowForm(false); resetForm(); }}
                    className="text-muted-foreground hover:text-muted-foreground"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5">
                  {/* Top row: Nombre + Icono */}
                  <div className="grid grid-cols-[1fr_auto] gap-4 items-start">
                    {/* Nombre */}
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                        <Building2 size={18} />
                      </span>
                      <input
                        type="text"
                        id="orgName"
                        required
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        value={form.name}
                        onChange={(e) => {
                          setForm({ ...form, name: e.target.value });
                          setNameStatus("idle");
                        }}
                        onBlur={checkNameAvailability}
                        placeholder=" "
                        className={`peer w-full pl-11 pr-10 pt-5 pb-2 border rounded-xl text-sm text-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-brand-500 focus:border-brand-500 outline-none transition-all bg-transparent ${
                          nameStatus === "taken"
                            ? "border-red-400"
                            : nameStatus === "available"
                            ? "border-green-400"
                            : "border-border"
                        }`}
                      />
                      <label
                        htmlFor="orgName"
                        className="absolute left-11 top-1/2 -translate-y-1/2 text-sm text-muted-foreground transition-all duration-200 pointer-events-none peer-focus:top-2 peer-focus:translate-y-0 peer-focus:text-xs peer-focus:text-brand-600 dark:peer-focus:text-brand-300 peer-[:not(:placeholder-shown)]:top-2 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-xs"
                      >
                        Nombre de la organización
                      </label>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        {nameStatus === "checking" && <Loader2 className="h-4 w-4 text-muted-foreground animate-spin" />}
                        {nameStatus === "available" && <CheckCircle2 className="h-4 w-4 text-green-500" />}
                        {nameStatus === "taken" && <XCircle className="h-4 w-4 text-red-500" />}
                      </div>
                      {nameStatus === "taken" && (
                        <p className="text-xs text-red-500 mt-1">Este nombre ya está en uso</p>
                      )}
                      {form.name && nameStatus === "available" && (
                        <p className="text-xs text-muted-foreground mt-1">Identificador: <span className="font-mono">{generateSlug(form.name)}</span></p>
                      )}
                    </div>

                    {/* Icono */}
                    <label className="flex items-center gap-3 p-3 rounded-lg border-2 border-dashed border-border hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-brand-500/10 cursor-pointer transition-colors h-full">
                      {iconPreview ? (
                        <img src={iconPreview} alt="icon" className="h-10 w-10 rounded-lg object-cover border border-border" />
                      ) : (
                        <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                          <Upload className="h-4 w-4 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-brand-600 dark:text-brand-300 truncate">
                          {iconPreview ? "Cambiar" : "Icono"}
                        </p>
                        <p className="text-xs text-muted-foreground">PNG / JPG</p>
                      </div>
                      <input type="file" accept="image/*" onChange={handleIconChange} className="hidden" />
                    </label>
                  </div>

                  {/* Owner + Config in 2 columns */}
                  <div className="grid grid-cols-2 gap-6 pt-4 border-t border-border">
                    {/* Left column: Owner */}
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Propietario de la cuenta</p>
                      <div className="space-y-3">
                        <div>
                          <label className="block text-sm font-medium text-foreground mb-1.5">Email del propietario</label>
                          <input
                            type="email"
                            value={form.ownerEmail}
                            onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                            placeholder="owner@empresa.com"
                            className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                          />
                          <p className="text-xs text-muted-foreground mt-1">Se le enviará una invitación como propietario</p>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-foreground mb-1.5">Nombre del propietario</label>
                          <input
                            type="text"
                            value={form.ownerName}
                            onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                            placeholder="Nombre completo (opcional)"
                            className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Right column: Config */}
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Configuración</p>
                      <div className="space-y-3">
                        <div>
                          <label className="block text-sm font-medium text-foreground mb-1.5">Máximo de agentes</label>
                          <NumberField
                            decimals={0}
                            min={1}
                            value={form.maxAgents}
                            onChange={(v) => v != null && setForm({ ...form, maxAgents: Math.max(1, v) })}
                            className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                          />
                          <p className="text-xs text-muted-foreground mt-1">Número máximo de usuarios permitidos</p>
                        </div>

                        {/* isDev toggle */}
                        <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/50">
                          <div>
                            <p className="text-sm font-medium text-foreground">Cuenta de desarrollo</p>
                            <p className="text-xs text-muted-foreground mt-0.5">Webhooks al entorno de desarrollo</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, isDev: !form.isDev })}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                              form.isDev ? 'bg-brand-600' : 'bg-gray-300 dark:bg-gray-600'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-card transition-transform shadow-sm ${
                                form.isDev ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Plan de créditos - 2 columns */}
                  <div className="pt-4 border-t border-border">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Plan de créditos</p>
                    <div className="grid grid-cols-2 gap-4">
                      {/* Monthly credits */}
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">Créditos mensuales</label>
                        <NumberField
                          decimals={0}
                          min={0}
                          value={form.monthlyCredits}
                          onChange={(v) => setForm({ ...form, monthlyCredits: v ?? 0 })}
                          className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Créditos otorgados al inicio de cada mes</p>
                      </div>

                      {/* Rollover toggle */}
                      <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/50 self-start">
                        <div>
                          <p className="text-sm font-medium text-foreground">Acumular créditos</p>
                          <p className="text-xs text-muted-foreground mt-0.5">Los no usados se acumulan al renovar</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, rollover: !form.rollover })}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ml-2 ${
                            form.rollover ? 'bg-brand-600' : 'bg-gray-300 dark:bg-gray-600'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-card transition-transform shadow-sm ${
                              form.rollover ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Submit */}
                  <div className="flex justify-end gap-3 pt-4 border-t border-border">
                    <button
                      type="button"
                      onClick={() => { setShowForm(false); resetForm(); }}
                      className="px-5 py-2.5 rounded-full border border-border text-sm font-semibold text-foreground hover:bg-muted transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={loading || nameStatus === "taken" || nameStatus === "checking" || !form.name.trim()}
                      className={btnPrimary}
                    >
                      <span className="absolute inset-0 rounded-full bg-gradient-to-br from-white/20 via-white/5 to-transparent pointer-events-none" />
                      <span>{loading ? "Creando..." : "Crear Cuenta"}</span>
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Image Cropper */}
        <AnimatePresence>
          {cropperSrc && (
            <ImageCropper
              imageSrc={cropperSrc}
              fileName={cropperFileName}
              aspect={1}
              title="Recortar icono"
              onCropComplete={handleCropComplete}
              onCancel={handleCropCancel}
            />
          )}
        </AnimatePresence>

        {/* Delete Confirmation Modal */}
        <ConfirmModal
          open={!!deleteTenant}
          onClose={() => setDeleteTenant(null)}
          onConfirm={confirmDeleteTenant}
          title="Eliminar cuenta"
          description={`Se eliminará la cuenta "${deleteTenant?.name}". Los usuarios perderán acceso inmediatamente. Esta acción se puede revertir desde la base de datos.`}
          confirmLabel="Eliminar"
          variant="danger"
          loading={deleteLoading}
        />
      </motion.div>

      {/* Recharge Modal */}
      <AnimatePresence>
        {rechargeModalTenant && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
            onClick={() => setRechargeModalTenant(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.15, ease: "easeIn" } }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl shadow-2xl border border-border bg-popover p-6"
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-lg font-extrabold text-foreground tracking-tight">Cargar créditos</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">{rechargeModalTenant.name}</p>
                </div>
                <button onClick={() => setRechargeModalTenant(null)} className="p-1 rounded-full hover:bg-muted text-muted-foreground">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Balance actual */}
              {rechargeBalance !== null && (
                <div className="p-3 rounded-lg bg-brand-50 dark:bg-brand-500/10 border border-brand-100 dark:border-brand-500/25 mb-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-brand-800 dark:text-brand-200">Balance actual</p>
                    <p className="text-lg font-bold text-brand-700 dark:text-brand-100">{rechargeBalance.toLocaleString()}</p>
                  </div>
                </div>
              )}

              {/* Amount input */}
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Créditos a cargar</label>
                <NumberField
                  decimals={0}
                  min={1}
                  value={rechargeValue || null}
                  placeholder="0"
                  onChange={(v) => setRechargeValue(v ?? 0)}
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setRechargeModalTenant(null)}
                  className="px-5 py-2.5 rounded-full border border-border text-sm font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleRecharge}
                  disabled={rechargeLoading || rechargeValue < 1}
                  className={btnPrimary}
                >
                  <span className="absolute inset-0 rounded-full bg-gradient-to-br from-white/20 via-white/5 to-transparent pointer-events-none" />
                  <span>{rechargeLoading ? 'Cargando...' : 'Cargar créditos'}</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
