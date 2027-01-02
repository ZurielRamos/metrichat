import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Users, Plus, X, Loader2, Trash2, Mail, UserPlus, CheckCircle } from "lucide-react";
import { Pill, SectionCard, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import axios from "axios";

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || "/api" });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

interface TenantData {
  id: string;
  maxUsers: number;
}

interface MemberUser {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
}

interface UserTenantMember {
  id: string;
  userId: string;
  role: string;
  user: MemberUser;
}

type ModalMode = null | "add" | "edit";
type AddStep = "email" | "existing-role" | "new-user" | "done";

const roles = [
  { value: "admin", label: "Administrador", description: "Acceso total a la cuenta" },
  { value: "agent", label: "Agente", description: "Gestiona conversaciones y contactos" },
];

export function TeamCard() {
  const { slug } = useParams();
  const { user } = useAuth();
  const currentTenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = currentTenant?.tenantId;

  const [members, setMembers] = useState<UserTenantMember[]>([]);
  const [maxUsers, setMaxUsers] = useState(10);
  const [loading, setLoading] = useState(true);

  // Modal state
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [editingMember, setEditingMember] = useState<UserTenantMember | null>(null);
  const [selectedRole, setSelectedRole] = useState("viewer");
  const [saving, setSaving] = useState(false);

  // Add stepper state
  const [addStep, setAddStep] = useState<AddStep>("email");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [checking, setChecking] = useState(false);
  const [foundUser, setFoundUser] = useState<{ id: string; name: string; email: string } | null>(null);
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (tenantId) loadData();
  }, [tenantId]);

  async function loadData() {
    setLoading(true);
    try {
      const [tenantRes, membersRes] = await Promise.all([
        api.get<TenantData>(`/account/${slug}`),
        api.get<UserTenantMember[]>(`/account/${slug}/members`),
      ]);
      setMaxUsers(tenantRes.data.maxUsers);
      setMembers(membersRes.data);
    } catch {
      setMembers([]);
    } finally {
      setLoading(false);
    }
  }

  function openAdd() {
    setModalMode("add");
    setAddStep("email");
    setEmail("");
    setEmailError("");
    setFoundUser(null);
    setNewName("");
    setNewPassword("");
    setSelectedRole("viewer");
  }

  function openEdit(member: UserTenantMember) {
    setModalMode("edit");
    setEditingMember(member);
    setSelectedRole(member.role);
  }

  function closeModal() {
    setModalMode(null);
    setEditingMember(null);
    setAddStep("email");
    setEmail("");
    setEmailError("");
    setFoundUser(null);
    setNewName("");
    setNewPassword("");
    setSelectedRole("viewer");
  }

  async function handleCheckEmail() {
    if (!email.trim()) return;
    setChecking(true);
    setEmailError("");
    try {
      const { data } = await api.get<{ exists: boolean; user?: { id: string; name: string; email: string } }>(`/users/find-by-email/${encodeURIComponent(email)}`);
      if (data.exists && data.user) {
        // Check if already a member
        const alreadyMember = members.some((m) => m.userId === data.user!.id);
        if (alreadyMember) {
          setEmailError("Este usuario ya es miembro del equipo.");
          setFoundUser(null);
        } else {
          setFoundUser(data.user);
          setAddStep("existing-role");
        }
      } else {
        setFoundUser(null);
        setAddStep("new-user");
      }
    } catch {
      setFoundUser(null);
      setAddStep("new-user");
    } finally {
      setChecking(false);
    }
  }

  async function handleAddExisting() {
    if (!foundUser || !tenantId) return;
    setSaving(true);
    try {
      await api.post(`/account/${slug}/members`, {
        userId: foundUser.id,
        role: selectedRole,
      });
      setAddStep("done");
      await loadData();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateAndAdd() {
    if (!tenantId || !newName.trim() || !newPassword.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.post<{ id: string }>(`/account/${slug}/members/create`, {
        name: newName,
        email,
        password: newPassword,
        role: selectedRole,
      });
      setFoundUser({ id: data.id, name: newName, email });
      setAddStep("done");
      await loadData();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateRole() {
    if (!editingMember || !tenantId) return;
    setSaving(true);
    try {
      await api.post(`/account/${slug}/members`, {
        userId: editingMember.userId,
        role: selectedRole,
      });
      await loadData();
      closeModal();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    if (!editingMember || !tenantId) return;
    setSaving(true);
    try {
      await api.delete(`/account/${slug}/members/${editingMember.userId}`);
      await loadData();
      closeModal();
    } catch {
      // error
    } finally {
      setSaving(false);
    }
  }

  const currentCount = members.length;
  const canAdd = currentCount < maxUsers;

  function getInitials(name: string) {
    return name
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }

  return (
    <>
      <SectionCard
        icon={Users}
        title="Equipo"
        description="Gestiona los miembros y permisos del equipo en esta cuenta."
        action={
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground font-medium">{currentCount}</span>
              <span className="text-sm text-muted-foreground">/ {maxUsers}</span>
            </div>
            {canAdd && (
              <button onClick={openAdd} className={cn(btnPrimary, "px-4 py-2")}>
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </button>
            )}
          </div>
        }
      >
        {loading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* Progress bar */}
            <div className="flex items-center gap-3 mb-5">
              <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all bg-accent-500"
                  style={{ width: `${Math.min((currentCount / maxUsers) * 100, 100)}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground shrink-0">
                {maxUsers - currentCount} disponibles
              </span>
            </div>

            {/* Members list */}
            <div className="space-y-1">
              {members.map((member) => (
                <button
                  key={member.id}
                  onClick={() => openEdit(member)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-muted transition-colors text-left"
                >
                  <div className="h-9 w-9 rounded-full bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400 flex items-center justify-center text-xs font-bold shrink-0">
                    {getInitials(member.user.name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {member.user.name}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {member.user.email}
                    </p>
                  </div>
                  <Pill tone={member.role === "owner" ? "warning" : member.role === "admin" ? "brand" : "neutral"}>
                    {member.role === "owner" ? "Propietario" : member.role === "admin" ? "Administrador" : "Agente"}
                  </Pill>
                </button>
              ))}
            </div>
          </>
        )}
      </SectionCard>

      {/* Edit Modal */}
      <AnimatePresence>
        {modalMode === "edit" && editingMember && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-brand-900/60 z-50 backdrop-blur-sm"
              onClick={closeModal}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
            >
              <div className="bg-card rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-border" onClick={(e) => e.stopPropagation()}>
                <div className="px-6 pt-6 pb-4 border-b border-border flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-extrabold text-foreground tracking-tight">Editar miembro</h3>
                    <p className="text-sm text-muted-foreground mt-0.5">{editingMember.user.name}</p>
                  </div>
                  <button onClick={closeModal} className="text-muted-foreground hover:text-foreground">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="px-6 py-5">
                  <label className="block text-sm font-medium text-foreground mb-2">Rol</label>
                  <div className="space-y-2">
                    {roles.map((role) => (
                      <button
                        key={role.value}
                        type="button"
                        onClick={() => setSelectedRole(role.value)}
                        className={cn(
                          "w-full flex items-center gap-3 px-4 py-3 rounded-lg border-2 text-left transition-all",
                          selectedRole === role.value
                            ? "border-brand-500 bg-brand-50"
                            : "border-border hover:border-border"
                        )}
                      >
                        <div className={cn(
                          "h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0",
                          selectedRole === role.value ? "border-brand-500" : "border-border"
                        )}>
                          {selectedRole === role.value && <div className="h-2 w-2 rounded-full bg-brand-500" />}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">{role.label}</p>
                          <p className="text-xs text-muted-foreground">{role.description}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-border bg-muted flex items-center justify-between">
                  <button
                    onClick={handleRemove}
                    disabled={saving}
                    className="flex items-center gap-1.5 text-sm text-red-600 hover:text-red-700 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Quitar del equipo
                  </button>
                  <div className="flex items-center gap-3">
                    <button className={btnSecondary} onClick={closeModal}>Cancelar</button>
                    <button className={btnPrimary} onClick={handleUpdateRole} disabled={saving} >
                      {saving ? "Guardando..." : "Guardar"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Add Modal (Stepper) */}
      <AnimatePresence>
        {modalMode === "add" && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-brand-900/60 z-50 backdrop-blur-sm"
              onClick={closeModal}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8, transition: { duration: 0.15, ease: "easeIn" } }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
            >
              <div className="bg-card rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-border" onClick={(e) => e.stopPropagation()}>
                {/* Header */}
                <div className="px-6 pt-6 pb-4 border-b border-border flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-extrabold text-foreground tracking-tight">Agregar miembro</h3>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {addStep === "email" && "Ingresa el correo electrónico del usuario"}
                      {addStep === "existing-role" && "Usuario encontrado — asígnale un rol"}
                      {addStep === "new-user" && "Usuario nuevo — completa los datos"}
                      {addStep === "done" && "Miembro agregado exitosamente"}
                    </p>
                  </div>
                  <button onClick={closeModal} className="text-muted-foreground hover:text-foreground">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Body */}
                <div className="px-6 py-5">
                  {/* Step 1: Email */}
                  {addStep === "email" && (
                    <div className="space-y-4">
                      <div className="h-12 w-12 rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400 flex items-center justify-center mx-auto mb-2">
                        <Mail className="h-6 w-6" />
                      </div>
                      <p className="text-center text-sm text-muted-foreground">
                        Si el usuario ya existe en la plataforma, se agregará directamente al equipo.
                        Si no, podrás crear una cuenta nueva.
                      </p>
                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">
                          Correo electrónico
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => { setEmail(e.target.value); setEmailError(""); }}
                          onKeyDown={(e) => e.key === "Enter" && handleCheckEmail()}
                          placeholder="nombre@empresa.com"
                          className={cn(
                            inputBase,
                            emailError && "border-red-300"
                          )}
                        />
                        {emailError && (
                          <p className="text-xs text-red-600 mt-1.5">{emailError}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Step 2a: Existing user — pick role */}
                  {addStep === "existing-role" && foundUser && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 dark:bg-green-500/10 dark:border-green-500/30 rounded-2xl">
                        <CheckCircle className="h-5 w-5 text-green-600 shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-green-800 dark:text-green-300">Usuario encontrado</p>
                          <p className="text-xs text-green-600">{foundUser.name} · {foundUser.email}</p>
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                          Asignar rol en este equipo
                        </label>
                        <div className="space-y-2">
                          {roles.map((role) => (
                            <button
                              key={role.value}
                              type="button"
                              onClick={() => setSelectedRole(role.value)}
                              className={cn(
                                "w-full flex items-center gap-3 px-4 py-3 rounded-lg border-2 text-left transition-all",
                                selectedRole === role.value
                                  ? "border-brand-500 bg-brand-50"
                                  : "border-border hover:border-border"
                              )}
                            >
                              <div className={cn(
                                "h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0",
                                selectedRole === role.value ? "border-brand-500" : "border-border"
                              )}>
                                {selectedRole === role.value && <div className="h-2 w-2 rounded-full bg-brand-500" />}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-foreground">{role.label}</p>
                                <p className="text-xs text-muted-foreground">{role.description}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 2b: New user — create account */}
                  {addStep === "new-user" && (
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 p-3 bg-blue-50 border border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/30 rounded-2xl">
                        <UserPlus className="h-5 w-5 text-blue-600 shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-blue-800 dark:text-blue-300">Usuario nuevo</p>
                          <p className="text-xs text-blue-600">Se creará una cuenta con el email: {email}</p>
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">Nombre completo</label>
                        <input
                          type="text"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="Juan Pérez"
                          className={inputBase}
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-foreground mb-1.5">Contraseña temporal</label>
                        <input
                          type="text"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Mín. 6 caracteres"
                          className={inputBase}
                        />
                        <p className="text-xs text-muted-foreground mt-1">El usuario deberá cambiarla al primer ingreso.</p>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-foreground mb-2">Rol</label>
                        <div className="space-y-2">
                          {roles.map((role) => (
                            <button
                              key={role.value}
                              type="button"
                              onClick={() => setSelectedRole(role.value)}
                              className={cn(
                                "w-full flex items-center gap-3 px-4 py-3 rounded-lg border-2 text-left transition-all",
                                selectedRole === role.value
                                  ? "border-brand-500 bg-brand-50"
                                  : "border-border hover:border-border"
                              )}
                            >
                              <div className={cn(
                                "h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0",
                                selectedRole === role.value ? "border-brand-500" : "border-border"
                              )}>
                                {selectedRole === role.value && <div className="h-2 w-2 rounded-full bg-brand-500" />}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-foreground">{role.label}</p>
                                <p className="text-xs text-muted-foreground">{role.description}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 3: Done */}
                  {addStep === "done" && (
                    <div className="text-center py-4">
                      <div className="h-14 w-14 rounded-full bg-accent-50 flex items-center justify-center mx-auto mb-3">
                        <CheckCircle className="h-7 w-7 text-accent-500" />
                      </div>
                      <h4 className="text-lg font-semibold text-foreground">Miembro agregado</h4>
                      <p className="text-sm text-muted-foreground mt-1">
                        {foundUser?.name} ahora forma parte del equipo como <strong className="capitalize">{selectedRole}</strong>.
                      </p>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-border bg-muted flex items-center justify-end gap-3">
                  {addStep === "email" && (
                    <>
                      <button className={btnSecondary} onClick={closeModal}>Cancelar</button>
                      <button className={btnPrimary} onClick={handleCheckEmail} disabled={checking || !email.trim() || !email.includes("@")} >
                        {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        {checking ? "Verificando..." : "Continuar"}
                      </button>
                    </>
                  )}

                  {addStep === "existing-role" && (
                    <>
                      <button className={btnSecondary} onClick={() => setAddStep("email")}>Atrás</button>
                      <button className={btnPrimary} onClick={handleAddExisting} disabled={saving} >
                        {saving ? "Agregando..." : "Agregar al equipo"}
                      </button>
                    </>
                  )}

                  {addStep === "new-user" && (
                    <>
                      <button className={btnSecondary} onClick={() => setAddStep("email")}>Atrás</button>
                      <button className={btnPrimary} onClick={handleCreateAndAdd} disabled={saving || !newName.trim() || !newPassword.trim() || newPassword.length < 6} >
                        {saving ? "Creando..." : "Crear y agregar"}
                      </button>
                    </>
                  )}

                  {addStep === "done" && (
                    <button className={btnPrimary} onClick={closeModal}>
                      Cerrar
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
