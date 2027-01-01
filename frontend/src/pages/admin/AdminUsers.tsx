import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  LifeBuoy,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { ConfirmModal } from "@/components/ConfirmModal";
import { ModalShell } from "@/components/form-ui";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { FilterChips, Pill, SearchInput, StatTile, btnGhost, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { PLATFORM_ROLE_DESCRIPTIONS, PLATFORM_ROLE_LABELS, type PlatformRole } from "@/lib/platform";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { cn } from "@/lib/utils";

interface Tenant {
  id: string;
  name: string;
  slug: string;
}

interface UserTenantRole {
  id: string;
  tenantId: string;
  role: string;
  status?: string;
  tenant: Tenant;
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  platformRole?: PlatformRole | null;
  twoFactorEnabledAt?: string | null;
  isActive: boolean;
  tenantRoles: UserTenantRole[];
  createdAt: string;
}

type Filter = "all" | "platform" | "accounts" | "inactive";

const ASSIGNABLE_ROLES = [
  { value: "admin", label: "Administrador" },
  { value: "agent", label: "Agente" },
];

const roleOf = (u: UserItem): PlatformRole | null => u.platformRole ?? (u.isSuperAdmin ? "platform_owner" : null);
const errMsg = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** Avatar con la inicial (el equipo de la plataforma con el color de marca). */
function Avatar({ user }: { user: UserItem }) {
  return (
    <span
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold",
        roleOf(user) ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-700 dark:bg-brand-700/40 dark:text-brand-100",
        !user.isActive && "opacity-50",
      )}
    >
      {user.name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Gestión de todas las personas con acceso: el equipo de la plataforma y los usuarios de las cuentas. */
export function AdminUsers() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<UserItem[] | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [menu, setMenu] = useState<{ x: number; y: number; user: UserItem } | null>(null);
  const [editing, setEditing] = useState<UserItem | "new" | null>(null);
  const [resetTwoFactor, setResetTwoFactor] = useState<UserItem | null>(null);
  const [toggleActive, setToggleActive] = useState<UserItem | null>(null);

  const fetchUsers = () => api.get<UserItem[]>("/users").then(({ data }) => setUsers(data)).catch(() => setUsers([]));
  useEffect(() => {
    fetchUsers();
    api.get<Tenant[]>("/tenants").then(({ data }) => setTenants(data)).catch(() => {});
  }, []);

  useEffect(() => {
    const close = () => setMenu(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  const all = useMemo(() => users ?? [], [users]);
  const platform = all.filter((u) => roleOf(u));
  const stats = {
    total: all.length,
    platform: platform.length,
    platformNo2fa: platform.filter((u) => !u.twoFactorEnabledAt).length,
    accounts: all.length - platform.length,
    inactive: all.filter((u) => !u.isActive).length,
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((u) => {
      if (filter === "platform" && !roleOf(u)) return false;
      if (filter === "accounts" && roleOf(u)) return false;
      if (filter === "inactive" && u.isActive) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.tenantRoles.some((tr) => tr.tenant?.name.toLowerCase().includes(q));
    });
  }, [all, search, filter]);

  const openMenu = (e: React.MouseEvent, user: UserItem) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(e.clientX, window.innerWidth - 260);
    const y = Math.min(e.clientY, window.innerHeight - 260);
    setMenu({ x, y, user });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 px-1 pb-2 pt-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Usuarios</h1>
          <p className="mt-1 text-sm text-muted-foreground">El equipo de la plataforma y las personas que usan las cuentas de clientes.</p>
        </div>
        <button type="button" className={btnPrimary} onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" /> Nuevo usuario
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1, ease: "easeOut" }}
        className="min-h-0 flex-1 space-y-5 overflow-auto py-4"
      >
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile icon={Users} label="Usuarios" value={stats.total.toLocaleString("es-CO")} />
          <StatTile
            icon={ShieldCheck}
            label="Equipo de la plataforma"
            value={stats.platform}
            hint={stats.platformNo2fa ? `${stats.platformNo2fa} sin verificación en dos pasos` : "Todos con verificación"}
            tone={stats.platformNo2fa ? "warning" : "neutral"}
          />
          <StatTile icon={Building2} label="Usuarios de cuentas" value={stats.accounts.toLocaleString("es-CO")} />
          <StatTile icon={Ban} label="Inhabilitados" value={stats.inactive} tone={stats.inactive ? "danger" : "neutral"} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[240px] flex-1">
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nombre, correo o cuenta" />
          </div>
          <FilterChips<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "Todos" },
              { value: "platform", label: "Equipo de la plataforma" },
              { value: "accounts", label: "Usuarios de cuentas" },
              { value: "inactive", label: "Inhabilitados" },
            ]}
          />
        </div>

        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
          {users === null ? (
            <div className="flex justify-center py-14">
              <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Users className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-bold text-foreground">{all.length === 0 ? "Aún no hay usuarios" : "Ningún usuario coincide"}</p>
              <p className="mt-1 text-sm text-muted-foreground">{all.length === 0 ? "Crea el primero para empezar." : "Prueba con otra búsqueda o filtro."}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <th className="px-5 py-3">Usuario</th>
                    <th className="px-5 py-3">Tipo</th>
                    <th className="px-5 py-3">Cuentas</th>
                    <th className="px-5 py-3">Estado</th>
                    <th className="w-12 px-3 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((u) => {
                    const role = roleOf(u);
                    return (
                      <tr
                        key={u.id}
                        onContextMenu={(e) => openMenu(e, u)}
                        onDoubleClick={() => setEditing(u)}
                        className={cn("border-b border-border align-top transition-colors last:border-0", menu?.user.id === u.id ? "bg-brand-50/60 dark:bg-brand-700/20" : "hover:bg-muted/40")}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar user={u} />
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate font-semibold text-foreground">
                                {u.name}
                                {u.id === me?.id && <Pill tone="brand">Tú</Pill>}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          {role ? (
                            <div className="flex flex-col items-start gap-1">
                              <Pill tone="brand" icon={ShieldCheck}>{PLATFORM_ROLE_LABELS[role]}</Pill>
                              {u.twoFactorEnabledAt ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 dark:text-green-400">
                                  <CheckCircle2 className="h-3 w-3" /> Verificación activa
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  <AlertTriangle className="h-3 w-3" /> Sin verificación en dos pasos
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground">Usuario de cuentas</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          {role ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                <LifeBuoy className="h-3.5 w-3.5" /> Entra a todas como soporte
                              </span>
                              {u.tenantRoles.length > 0 && (
                                <p className="flex items-start gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                  <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
                                  Aún es miembro de {u.tenantRoles.length} {u.tenantRoles.length === 1 ? "cuenta" : "cuentas"}: la migración 021 las retira
                                  {u.tenantRoles.some((tr) => tr.role === "owner") && " (donde sea el único propietario, asigna otro antes)"}.
                                </p>
                              )}
                            </div>
                          ) : u.tenantRoles.length === 0 ? (
                            <span className="text-xs text-muted-foreground">Sin cuentas</span>
                          ) : (
                            <div className="flex max-w-md flex-wrap gap-1">
                              {u.tenantRoles.slice(0, 4).map((tr) => (
                                <Pill key={tr.id} tone={tr.status === "pending" ? "warning" : "neutral"} icon={Building2}>
                                  {tr.tenant?.name ?? "—"} · {tenantRoleLabel(tr.role)}
                                  {tr.status === "pending" && " · pendiente"}
                                </Pill>
                              ))}
                              {u.tenantRoles.length > 4 && <Pill tone="neutral">+{u.tenantRoles.length - 4} más</Pill>}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <Pill tone={u.isActive ? "success" : "danger"}>{u.isActive ? "Activo" : "Inhabilitado"}</Pill>
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            aria-label={`Acciones de ${u.name}`}
                            onClick={(e) => openMenu(e, u)}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Doble clic en un usuario para editarlo; clic derecho o ⋯ para ver todas sus acciones.</p>
      </motion.div>

      {/* Menú de acciones */}
      {menu && (
        <div
          className="fixed z-[100] w-60 rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
          style={{ top: menu.y, left: menu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-1 border-b border-border px-3 pb-2 pt-1">
            <p className="truncate text-sm font-semibold text-foreground">{menu.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{menu.user.email}</p>
          </div>
          <MenuItem icon={Pencil} onClick={() => { setEditing(menu.user); setMenu(null); }}>
            {roleOf(menu.user) ? "Editar datos y rol" : "Editar datos y cuentas"}
          </MenuItem>
          {roleOf(menu.user) && menu.user.twoFactorEnabledAt && menu.user.id !== me?.id && (
            <MenuItem icon={ShieldOff} onClick={() => { setResetTwoFactor(menu.user); setMenu(null); }}>
              Reiniciar verificación en dos pasos
            </MenuItem>
          )}
          {menu.user.id !== me?.id && (
            <>
              <div className="my-1.5 border-t border-border" />
              <MenuItem icon={menu.user.isActive ? Ban : UserCheck} tone={menu.user.isActive ? "danger" : "default"} onClick={() => { setToggleActive(menu.user); setMenu(null); }}>
                {menu.user.isActive ? "Inhabilitar acceso" : "Habilitar acceso"}
              </MenuItem>
            </>
          )}
        </div>
      )}

      {editing && (
        <UserFormModal
          user={editing === "new" ? null : editing}
          tenants={tenants}
          isMe={editing !== "new" && editing.id === me?.id}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            fetchUsers();
          }}
        />
      )}

      <ConfirmModal
        open={!!toggleActive}
        onClose={() => setToggleActive(null)}
        onConfirm={async () => {
          if (!toggleActive) return;
          try {
            await api.put(`/users/${toggleActive.id}`, { isActive: !toggleActive.isActive });
            toast.success(toggleActive.isActive ? "Acceso inhabilitado" : "Acceso habilitado");
            setToggleActive(null);
            fetchUsers();
          } catch (err) {
            toast.error(errMsg(err, "No se pudo cambiar el acceso"));
          }
        }}
        title={toggleActive?.isActive ? "Inhabilitar acceso" : "Habilitar acceso"}
        description={
          toggleActive?.isActive
            ? `${toggleActive?.name ?? ""} no podrá iniciar sesión hasta que lo vuelvas a habilitar. Sus datos y cuentas se conservan.`
            : `${toggleActive?.name ?? ""} podrá volver a iniciar sesión con su contraseña.`
        }
        confirmLabel={toggleActive?.isActive ? "Inhabilitar" : "Habilitar"}
        variant={toggleActive?.isActive ? "warning" : "default"}
      />

      <ConfirmModal
        open={!!resetTwoFactor}
        onClose={() => setResetTwoFactor(null)}
        onConfirm={async () => {
          if (!resetTwoFactor) return;
          try {
            await api.post(`/admin/platform-roles/${resetTwoFactor.id}/reset-2fa`);
            toast.success("Verificación reiniciada. La persona deberá configurarla al volver a entrar.");
            setResetTwoFactor(null);
            fetchUsers();
          } catch (err) {
            toast.error(errMsg(err, "No se pudo reiniciar la verificación"));
          }
        }}
        title="Reiniciar verificación en dos pasos"
        description={`${resetTwoFactor?.name ?? ""} perderá sus métodos y códigos de recuperación, y tendrá que configurarla de nuevo. Hazlo solo si confirmaste su identidad por otro medio (por ejemplo, perdió el celular). Se le enviará un aviso por correo.`}
        confirmLabel="Reiniciar"
        variant="warning"
        verificationText="REINICIAR"
        verificationPlaceholder="Escribe REINICIAR"
      />
    </div>
  );
}

function MenuItem({ icon: Icon, children, onClick, tone = "default" }: { icon: typeof Pencil; children: ReactNode; onClick: () => void; tone?: "default" | "danger" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors",
        tone === "danger" ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10" : "text-foreground hover:bg-muted",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" /> {children}
    </button>
  );
}

/**
 * Crear o editar un usuario. Primero se elige el tipo: el equipo de la plataforma tiene un rol y no
 * pertenece a cuentas; los usuarios de cuentas tienen una o más cuentas con su rol en cada una.
 */
function UserFormModal({
  user,
  tenants,
  isMe,
  onClose,
  onSaved,
}: {
  user: UserItem | null;
  tenants: Tenant[];
  isMe: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialRole = user ? roleOf(user) : null;
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [kind, setKind] = useState<"accounts" | "platform">(initialRole ? "platform" : "accounts");
  const [platformRole, setPlatformRole] = useState<PlatformRole>(initialRole ?? "platform_support");
  const [roles, setRoles] = useState<{ tenantId: string; role: string }[]>(
    user?.tenantRoles.map((tr) => ({ tenantId: tr.tenantId, role: tr.role })) ?? [],
  );
  const [emailStatus, setEmailStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [saving, setSaving] = useState(false);

  const checkEmail = async () => {
    if (user || !email.includes("@")) return;
    setEmailStatus("checking");
    try {
      const { data } = await api.get<{ available: boolean }>(`/users/check-email/${encodeURIComponent(email.trim())}`);
      setEmailStatus(data.available ? "available" : "taken");
    } catch {
      setEmailStatus("idle");
    }
  };

  const leavingAccounts = kind === "platform" && !initialRole ? user?.tenantRoles ?? [] : [];
  const valid =
    name.trim().length >= 2 &&
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) &&
    (user ? password.length === 0 || password.length >= 6 : password.length >= 6) &&
    emailStatus !== "taken" &&
    roles.every((r) => r.tenantId);

  async function save() {
    setSaving(true);
    try {
      if (!user) {
        const { data } = await api.post<UserItem>("/users", {
          name: name.trim(),
          email: email.trim(),
          password,
          isSuperAdmin: kind === "platform" && platformRole === "platform_owner",
          tenantRoles: kind === "accounts" ? roles : [],
        });
        if (kind === "platform" && platformRole !== "platform_owner") {
          await api.put(`/admin/platform-roles/${data.id}`, { platformRole });
        }
        toast.success("Usuario creado");
      } else {
        const payload: Record<string, unknown> = { name: name.trim(), email: email.trim() };
        if (password) payload.password = password;
        await api.put(`/users/${user.id}`, payload);
        const nextRole = kind === "platform" ? platformRole : null;
        if (nextRole !== initialRole) {
          // Al pasar al equipo de la plataforma el servidor retira sus membresías (o lo rechaza si es único propietario).
          await api.put(`/admin/platform-roles/${user.id}`, { platformRole: nextRole });
        }
        if (kind === "accounts") {
          await api.put(`/users/${user.id}/tenants`, { roles });
        }
        toast.success("Cambios guardados");
      }
      onSaved();
    } catch (err) {
      toast.error(errMsg(err, "No se pudo guardar el usuario"));
    } finally {
      setSaving(false);
    }
  }

  const usedTenants = new Set(roles.map((r) => r.tenantId));

  return (
    <ModalShell title={user ? `Editar ${user.name}` : "Nuevo usuario"} onClose={onClose} busy={saving} wide>
      <div className="space-y-6 px-6 py-5">
        {/* Datos */}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Nombre completo</span>
            <input className={inputBase} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Juan Pérez" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Correo electrónico</span>
            <div className="relative">
              <input
                className={cn(inputBase, "pr-10", emailStatus === "taken" && "border-red-400", emailStatus === "available" && "border-green-400")}
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailStatus("idle");
                }}
                onBlur={checkEmail}
                placeholder="juan@empresa.com"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                {emailStatus === "checking" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                {emailStatus === "available" && <CheckCircle2 className="h-4 w-4 text-green-500" />}
                {emailStatus === "taken" && <XCircle className="h-4 w-4 text-red-500" />}
              </span>
            </div>
            {emailStatus === "taken" && <span className="mt-1 block text-xs text-red-600">Este correo ya está registrado.</span>}
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">{user ? "Nueva contraseña" : "Contraseña"}</span>
            <input
              className={cn(inputBase, "sm:max-w-sm")}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={user ? "Déjala vacía para no cambiarla" : "Mínimo 6 caracteres"}
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              {user ? "Solo si quieres cambiarla. La persona podrá cambiarla desde su perfil." : "La persona podrá cambiarla desde su perfil."}
            </span>
          </label>
        </div>

        {/* Tipo */}
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground">Tipo de usuario</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              { value: "accounts", icon: Building2, title: "Usuario de cuentas", text: "Pertenece a una o más cuentas de clientes con un rol en cada una." },
              { value: "platform", icon: ShieldCheck, title: "Equipo de la plataforma", text: "Opera el panel. No pertenece a cuentas: entra a todas como soporte." },
            ] as const).map((o) => (
              <button
                key={o.value}
                type="button"
                disabled={isMe}
                onClick={() => setKind(o.value)}
                className={cn(
                  "rounded-2xl border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                  kind === o.value ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-700/20" : "border-border hover:border-brand-300 hover:bg-muted/40",
                )}
              >
                <o.icon className={cn("h-5 w-5", kind === o.value ? "text-brand-600 dark:text-brand-200" : "text-muted-foreground")} />
                <p className="mt-2 text-sm font-bold text-foreground">{o.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{o.text}</p>
              </button>
            ))}
          </div>
          {isMe && <p className="mt-2 text-xs text-muted-foreground">No puedes cambiar tu propio tipo de usuario ni tu rol.</p>}
        </div>

        {kind === "platform" ? (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-foreground">Rol en la plataforma</span>
              <DropdownSelect
                tall
                className="sm:max-w-sm"
                value={platformRole}
                onChange={(v) => setPlatformRole(v as PlatformRole)}
                options={(Object.keys(PLATFORM_ROLE_LABELS) as PlatformRole[]).map((r) => ({ value: r, label: PLATFORM_ROLE_LABELS[r] }))}
              />
              <span className="mt-1 block text-xs text-muted-foreground">{PLATFORM_ROLE_DESCRIPTIONS[platformRole]}.</span>
            </label>
            <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Deberá configurar la verificación en dos pasos al iniciar sesión. Hasta entonces no tendrá las acciones críticas (gestionar el equipo, cerrar períodos y entrar a cuentas de clientes).</span>
            </div>
            {leavingAccounts.length > 0 && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Saldrá de {leavingAccounts.map((tr) => `«${tr.tenant?.name}»`).join(", ")}: el equipo de la plataforma no pertenece a cuentas. Se puede revertir. Si es el único propietario de alguna, no se podrá hacer el cambio.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">Cuentas y rol en cada una</p>
              <button
                type="button"
                className={btnGhost}
                disabled={tenants.length === usedTenants.size}
                onClick={() => setRoles([...roles, { tenantId: tenants.find((t) => !usedTenants.has(t.id))?.id ?? "", role: "agent" }])}
              >
                <Plus className="h-3.5 w-3.5" /> Agregar cuenta
              </button>
            </div>
            {roles.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
                Sin cuentas. Agrega al menos una para que pueda entrar a la plataforma.
              </p>
            ) : (
              <ul className="space-y-2">
                {roles.map((r, i) => (
                  <li key={i} className="flex items-center gap-2 rounded-2xl border border-border bg-muted/30 p-2">
                    <TenantPicker
                      tenants={tenants.filter((t) => t.id === r.tenantId || !usedTenants.has(t.id))}
                      value={r.tenantId}
                      onChange={(v) => setRoles(roles.map((x, j) => (j === i ? { ...x, tenantId: v } : x)))}
                    />
                    {r.role === "owner" ? (
                      <Pill tone="brand" className="shrink-0">Propietario</Pill>
                    ) : (
                      <DropdownSelect
                        className="w-40 shrink-0"
                        value={r.role}
                        onChange={(v) => setRoles(roles.map((x, j) => (j === i ? { ...x, role: v } : x)))}
                        options={ASSIGNABLE_ROLES}
                      />
                    )}
                    <button
                      type="button"
                      aria-label="Quitar cuenta"
                      onClick={() => setRoles(roles.filter((_, j) => j !== i))}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">Administrador: control total de la cuenta. Agente: atiende conversaciones y contactos.</p>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
        <button type="button" className={btnSecondary} onClick={onClose} disabled={saving}>
          Cancelar
        </button>
        <button type="button" className={btnPrimary} onClick={save} disabled={!valid || saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {user ? "Guardar cambios" : "Crear usuario"}
        </button>
      </div>
    </ModalShell>
  );
}

/** Selector de cuenta con búsqueda. */
function TenantPicker({ tenants, value, onChange }: { tenants: Tenant[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const selected = tenants.find((t) => t.id === value);
  const filtered = tenants.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()) || t.slug.includes(q.toLowerCase()));

  useEffect(() => {
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2 text-sm shadow-sm transition-colors",
          open ? "border-brand-500 ring-4 ring-brand-500/15" : "border-border hover:border-brand-300",
        )}
      >
        <span className={cn("truncate", selected ? "font-medium text-foreground" : "text-muted-foreground")}>{selected?.name ?? "Elige una cuenta"}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[260px] overflow-hidden rounded-2xl border border-border bg-popover shadow-xl">
          <div className="border-b border-border p-2">
            <input className={cn(inputBase, "py-2")} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cuenta" autoFocus />
          </div>
          <div className="max-h-[220px] overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</p>
            ) : (
              filtered.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onChange(t.id);
                    setOpen(false);
                    setQ("");
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                    t.id === value ? "bg-brand-50 font-semibold text-brand-700 dark:bg-brand-700/30 dark:text-brand-100" : "text-foreground hover:bg-muted",
                  )}
                >
                  <Check className={cn("h-3.5 w-3.5 shrink-0", t.id === value ? "opacity-100" : "opacity-0")} />
                  <span className="truncate">{t.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">/{t.slug}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
