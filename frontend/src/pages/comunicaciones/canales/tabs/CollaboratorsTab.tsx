import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { Users, UserPlus, X, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";

interface Collaborator {
  id: string;
  inboxId: string;
  type: string;
  referenceId: string;
}

interface Agent {
  id: string;
  userId: string;
  role: string;
  user: { id: string; name: string; email: string };
}

interface Team {
  id: string;
  name: string;
  description: string | null;
}

export function CollaboratorsTab({ inboxId }: { inboxId: string }) {
  const { slug } = useParams();
  const { user } = useAuth();
  const tenantRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = tenantRole?.tenantId || "";

  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get<Collaborator[]>(`/chats/inboxes/${inboxId}/collaborators`),
      api.get(`/tenants/${tenantId}/members`),
      api.get<Team[]>("/teams", { params: { tenantId } }),
    ]).then(([collabRes, agentsRes, teamsRes]) => {
      setCollaborators(collabRes.data);
      setAgents(agentsRes.data);
      setTeams(teamsRes.data);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [inboxId, tenantId]);

  const assignedUserIds = collaborators.filter((c) => c.type === "user").map((c) => c.referenceId);
  const assignedTeamIds = collaborators.filter((c) => c.type === "team").map((c) => c.referenceId);
  const availableAgents = agents.filter((a) => !assignedUserIds.includes(a.userId));
  const availableTeams = teams.filter((t) => !assignedTeamIds.includes(t.id));

  const handleAdd = async (type: string, referenceId: string) => {
    const { data } = await api.post<Collaborator>(`/chats/inboxes/${inboxId}/collaborators`, { type, referenceId });
    setCollaborators((prev) => [...prev, data]);
  };

  const handleRemove = async (collaboratorId: string) => {
    await api.delete(`/chats/inboxes/${inboxId}/collaborators/${collaboratorId}`);
    setCollaborators((prev) => prev.filter((c) => c.id !== collaboratorId));
  };

  if (loading) return <div className="flex-1 flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex-1 overflow-y-auto p-5">
      <div className="max-w-2xl space-y-6">
        {/* Assigned agents */}
        <div>
          <h3 className="text-lg font-extrabold text-foreground mb-2 tracking-tight">Agentes asignados</h3>
          {assignedUserIds.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">Sin agentes asignados</p>
          ) : (
            <div className="space-y-1">
              {collaborators.filter((c) => c.type === "user").map((c) => {
                const agent = agents.find((a) => a.userId === c.referenceId);
                return (
                  <div key={c.id} className="flex items-center gap-3 px-3 py-2 rounded-2xl bg-muted border border-border">
                    <div className="h-7 w-7 rounded-full bg-brand-100 dark:bg-brand-500/20 flex items-center justify-center text-xs font-bold text-brand-700 dark:text-brand-200">
                      {agent?.user.name.charAt(0).toUpperCase() || "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{agent?.user.name || "Usuario"}</p>
                      <p className="text-[10px] text-muted-foreground truncate">{agent?.user.email}</p>
                    </div>
                    <button onClick={() => handleRemove(c.id)} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {availableAgents.length > 0 && (
            <div className="mt-2 space-y-1">
              {availableAgents.map((a) => (
                <button key={a.userId} onClick={() => handleAdd("user", a.userId)} className="w-full flex items-center gap-2.5 px-4 py-2 rounded-full border border-dashed border-border hover:border-brand-300 hover:bg-brand-50/30 dark:hover:bg-brand-500/10 transition-colors">
                  <UserPlus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{a.user.name}</span>
                  <span className="text-[10px] text-muted-foreground ml-auto">{a.user.email}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Assigned teams */}
        <div>
          <h3 className="text-lg font-extrabold text-foreground mb-2 tracking-tight">Equipos asignados</h3>
          {assignedTeamIds.length === 0 ? (
            <p className="text-xs text-muted-foreground py-2">Sin equipos asignados</p>
          ) : (
            <div className="space-y-1">
              {collaborators.filter((c) => c.type === "team").map((c) => {
                const team = teams.find((t) => t.id === c.referenceId);
                return (
                  <div key={c.id} className="flex items-center gap-3 px-3 py-2 rounded-2xl bg-muted border border-border">
                    <div className="h-7 w-7 rounded-full bg-purple-100 dark:bg-purple-500/20 flex items-center justify-center">
                      <Users className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{team?.name || "Equipo"}</p>
                      {team?.description && <p className="text-[10px] text-muted-foreground truncate">{team.description}</p>}
                    </div>
                    <button onClick={() => handleRemove(c.id)} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {availableTeams.length > 0 && (
            <div className="mt-2 space-y-1">
              {availableTeams.map((t) => (
                <button key={t.id} onClick={() => handleAdd("team", t.id)} className="w-full flex items-center gap-2.5 px-4 py-2 rounded-full border border-dashed border-border hover:border-purple-300 hover:bg-purple-50/30 dark:hover:bg-purple-500/10 transition-colors">
                  <Users className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{t.name}</span>
                  {t.description && <span className="text-[10px] text-muted-foreground ml-auto">{t.description}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
