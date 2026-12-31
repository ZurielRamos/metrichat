import { useEffect, useState, useRef } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Users, Plus, X, Loader2, CheckCircle2, Pencil, Mail, Trash2 } from "lucide-react";
import { api } from "@/services/api";

interface Agent {
  id: string;
  userId: string;
  role: string;
  status: string;
  user: { id: string; name: string; email: string };
}

export function Agentes() {
  const { slug } = useParams();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";
  const [agents, setAgents] = useState<Agent[]>([]);
  const [maxAgents, setMaxAgents] = useState<number>(5);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: "", email: "", role: "agent" });
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState<{ status: string; message: string } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; agent: Agent } | null>(null);
  const [roleChangeAgent, setRoleChangeAgent] = useState<Agent | null>(null);
  const [changingRole, setChangingRole] = useState<string | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  const loadAgents = () => {
    if (!tenantId) return;
    api.get("/tenants/" + tenantId + "/members").then(({ data }) => setAgents(data)).catch(() => {});
    api.get("/tenants/" + tenantId).then(({ data }) => setMaxAgents(data.maxAgents || 5)).catch(() => {});
  };

  useEffect(() => { loadAgents(); }, [tenantId]);

  // Close context menu on click outside
  useEffect(() => {
    if (!contextMenu) return;
    function handleClick(e: MouseEvent) {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) setContextMenu(null);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [contextMenu]);

  const handleContextMenu = (e: React.MouseEvent, agent: Agent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, agent });
  };

  const handleResendInvite = async (agent: Agent) => {
    setContextMenu(null);
    try {
      await api.post(`/tenants/${tenantId}/resend-invite`, { userId: agent.userId });
    } catch {}
  };

  const handleRemoveAgent = async (agent: Agent) => {
    setContextMenu(null);
    try {
      await api.delete(`/users/${agent.userId}/tenants/${tenantId}`);
      loadAgents();
    } catch {}
  };

  const handleChangeRole = async (agent: Agent, newRole: string) => {
    setChangingRole(newRole);
    try {
      await api.post(`/users/${agent.userId}/tenants`, { tenantId, role: newRole });
      setRoleChangeAgent(null);
      loadAgents();
    } catch {} finally {
      setChangingRole(null);
    }
  };

  const handleInvite = async () => {
    if (!inviteForm.name || !inviteForm.email || !inviteForm.role) return;
    setInviting(true);
    setInviteResult(null);
    try {
      const { data } = await api.post(`/tenants/${tenantId}/invite`, inviteForm);
      setInviteResult(data);
      loadAgents();
      setTimeout(() => {
        setShowInviteModal(false);
        setInviteForm({ name: "", email: "", role: "agent" });
        setInviteResult(null);
      }, 2000);
    } catch (err: any) {
      setInviteResult({ status: "error", message: err.response?.data?.message || "Error al invitar" });
    } finally {
      setInviting(false);
    }
  };

  const usagePercent = Math.min((agents.length / maxAgents) * 100, 100);
  const isNearLimit = agents.length >= maxAgents - 1;
  const isAtLimit = agents.length >= maxAgents;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="px-4 pt-4 border-b border-border flex items-center justify-between pb-3">
        <h2 className="text-lg font-extrabold text-foreground tracking-tight">Agentes</h2>
        {!isAtLimit && (
          <button
            onClick={() => setShowInviteModal(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-400 text-brand-900 shadow-md shadow-accent-500/30 transition hover:bg-accent-300"
            title="Agregar agente"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="px-3 py-2 border-b border-border flex items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5" />
          <span className="font-medium">{agents.length}/{maxAgents}</span>
        </div>
        <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : isNearLimit ? "bg-amber-500" : "bg-brand-500"}`}
            style={{ width: `${usagePercent}%` }}
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {agents.map((agent) => (
          <div
            key={agent.id}
            onContextMenu={(e) => handleContextMenu(e, agent)}
            className="flex items-center gap-3 px-3 py-3 hover:bg-muted/70 transition-colors cursor-default mx-2 my-1 rounded-2xl"
          >
            <div className="h-9 w-9 rounded-full bg-brand-100 dark:bg-brand-700 flex items-center justify-center text-sm font-bold text-brand-700 dark:text-brand-100 shrink-0">
              {agent.user.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-foreground truncate">{agent.user.name}</p>
                {agent.status === "pending" && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 font-medium border border-amber-200 dark:border-amber-500/30">
                    Sin confirmar
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground truncate">{agent.user.email}</p>
            </div>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${agent.role === "owner" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" : agent.role === "admin" ? "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300" : "bg-muted text-muted-foreground"}`}>
              {agent.role === "owner" ? "Propietario" : agent.role === "admin" ? "Administrador" : "Agente"}
            </span>
          </div>
        ))}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-50 w-48 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-1.5 animate-in fade-in zoom-in-95 duration-100"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          {contextMenu.agent.status === "pending" && (
            <>
              <button
                onClick={() => { setContextMenu(null); /* TODO: edit modal */ }}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors rounded-xl"
              >
                <Pencil className="h-4 w-4 text-muted-foreground" />
                Editar
              </button>
              <button
                onClick={() => handleResendInvite(contextMenu.agent)}
                className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors rounded-xl"
              >
                <Mail className="h-4 w-4 text-muted-foreground" />
                Reenviar correo
              </button>
            </>
          )}
          {contextMenu.agent.status === "active" && (
            <button
              onClick={() => { setRoleChangeAgent(contextMenu.agent); setContextMenu(null); }}
              className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors rounded-xl"
            >
              <Pencil className="h-4 w-4 text-muted-foreground" />
              Cambiar rol
            </button>
          )}
          <div className="border-t border-border my-1.5" />
          <button
            onClick={() => handleRemoveAgent(contextMenu.agent)}
            className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors rounded-xl"
          >
            <Trash2 className="h-4 w-4 text-red-400" />
            Eliminar
          </button>
        </div>
      )}

      {/* Role Change Modal */}
      {roleChangeAgent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
          onClick={() => setRoleChangeAgent(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl shadow-2xl border border-border bg-card text-card-foreground p-6"
          >
            <div className="mb-4">
              <h2 className="text-lg font-extrabold text-foreground tracking-tight">Cambiar rol</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {roleChangeAgent.user.name} · {roleChangeAgent.user.email}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => handleChangeRole(roleChangeAgent, "agent")}
                disabled={!!changingRole}
                className={`p-3 rounded-xl border-2 text-left transition-all disabled:opacity-70 ${
                  roleChangeAgent.role === "agent"
                    ? "border-brand-500 bg-brand-50 dark:bg-brand-700/40"
                    : "border-border hover:bg-muted"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  {changingRole === "agent" ? (
                    <Loader2 className="h-4 w-4 text-brand-600 animate-spin" />
                  ) : (
                    <svg className={`h-4 w-4 ${roleChangeAgent.role === "agent" ? "text-brand-600 dark:text-brand-300" : "text-muted-foreground"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                    </svg>
                  )}
                  <span className={`text-sm font-semibold ${roleChangeAgent.role === "agent" ? "text-brand-700 dark:text-brand-200" : "text-foreground"}`}>Agente</span>
                </div>
                <p className="text-[10px] text-muted-foreground">Responde conversaciones</p>
              </button>
              <button
                onClick={() => handleChangeRole(roleChangeAgent, "admin")}
                disabled={!!changingRole}
                className={`p-3 rounded-xl border-2 text-left transition-all disabled:opacity-70 ${
                  roleChangeAgent.role === "admin"
                    ? "border-purple-500 bg-purple-50 dark:bg-purple-500/15"
                    : "border-border hover:bg-muted"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  {changingRole === "admin" ? (
                    <Loader2 className="h-4 w-4 text-purple-600 animate-spin" />
                  ) : (
                    <svg className={`h-4 w-4 ${roleChangeAgent.role === "admin" ? "text-purple-600 dark:text-purple-400" : "text-muted-foreground"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                  )}
                  <span className={`text-sm font-semibold ${roleChangeAgent.role === "admin" ? "text-purple-700 dark:text-purple-300" : "text-foreground"}`}>Admin</span>
                </div>
                <p className="text-[10px] text-muted-foreground">Acceso total</p>
              </button>
            </div>

            <div className="mt-4 text-right">
              <button onClick={() => setRoleChangeAgent(null)} className="text-xs text-muted-foreground hover:text-foreground">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
          onClick={() => { setShowInviteModal(false); setInviteResult(null); }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl shadow-2xl border border-border bg-card text-card-foreground p-6"
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-extrabold text-foreground tracking-tight">Agregar miembro al equipo</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Invita a un nuevo miembro. Recibirá un correo con las instrucciones para acceder a la plataforma.
                </p>
              </div>
              <button onClick={() => { setShowInviteModal(false); setInviteResult(null); }} className="p-1 rounded-full hover:bg-muted text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Nombre completo</label>
                <input
                  type="text"
                  value={inviteForm.name}
                  onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                  placeholder="Ej: María García"
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Correo electrónico</label>
                <input
                  type="email"
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                  placeholder="maria@empresa.com"
                  className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Si ya tiene cuenta en Metri.chat, se le dará acceso automáticamente. Si no, se le creará una cuenta nueva.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-2">Rol en la cuenta</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setInviteForm({ ...inviteForm, role: "agent" })}
                    className={`p-3 rounded-xl border-2 text-left transition-all ${
                      inviteForm.role === "agent"
                        ? "border-brand-500 bg-brand-50 dark:bg-brand-700/40"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className={`h-7 w-7 rounded-lg flex items-center justify-center ${inviteForm.role === "agent" ? "bg-brand-100 dark:bg-brand-700" : "bg-muted"}`}>
                        <svg className={`h-4 w-4 ${inviteForm.role === "agent" ? "text-brand-600 dark:text-brand-300" : "text-muted-foreground"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                        </svg>
                      </div>
                      <span className={`text-sm font-semibold ${inviteForm.role === "agent" ? "text-brand-700 dark:text-brand-200" : "text-foreground"}`}>Agente</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      Puede ver y responder conversaciones asignadas a sus canales.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteForm({ ...inviteForm, role: "admin" })}
                    className={`p-3 rounded-xl border-2 text-left transition-all ${
                      inviteForm.role === "admin"
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-500/15"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className={`h-7 w-7 rounded-lg flex items-center justify-center ${inviteForm.role === "admin" ? "bg-purple-100 dark:bg-purple-500/20" : "bg-muted"}`}>
                        <svg className={`h-4 w-4 ${inviteForm.role === "admin" ? "text-purple-600 dark:text-purple-400" : "text-muted-foreground"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        </svg>
                      </div>
                      <span className={`text-sm font-semibold ${inviteForm.role === "admin" ? "text-purple-700 dark:text-purple-300" : "text-foreground"}`}>Administrador</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      Acceso total: gestiona canales, campañas, contactos y configuraciones.
                    </p>
                  </button>
                </div>
              </div>
            </div>

            {inviteResult && (
              <div className={`mt-4 p-3 rounded-2xl text-xs font-medium ${
                inviteResult.status === "error"
                  ? "bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/25"
                  : "bg-green-50 text-green-700 border border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/25"
              }`}>
                <div className="flex items-center gap-2">
                  {inviteResult.status !== "error" && <CheckCircle2 className="h-3.5 w-3.5" />}
                  {inviteResult.message}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
              <button
                onClick={() => { setShowInviteModal(false); setInviteResult(null); }}
                className="px-5 py-2.5 rounded-full border border-border text-sm font-semibold text-foreground hover:bg-muted transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleInvite}
                disabled={inviting || !inviteForm.name || !inviteForm.email}
                className="relative px-6 py-2.5 rounded-full text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed overflow-hidden shadow-lg border border-white/10 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-accent-500/30"
              >
                <span className="absolute inset-0 rounded-full bg-gradient-to-br from-white/20 via-white/5 to-transparent pointer-events-none" />
                <span className="relative flex items-center gap-2">
                  {inviting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {inviting ? "Enviando..." : "Invitar agente"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
