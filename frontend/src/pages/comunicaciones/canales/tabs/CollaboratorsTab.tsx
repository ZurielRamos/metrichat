import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { Users, UserPlus, X, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { DetailBody, SectionCard } from "@/components/ui/module-ui";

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

  if (loading) return <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-brand-500" /></div>;

  const Row = ({ avatar, title, subtitle, onRemove }: { avatar: React.ReactNode; title: string; subtitle?: string | null; onRemove: () => void }) => (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5">
      {avatar}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-foreground">{title}</p>
        {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      <button type="button" onClick={onRemove} title="Quitar" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
  const AddChip = ({ label, onClick }: { label: string; onClick: () => void }) => (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-brand-300 px-3 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:border-brand-500 hover:bg-brand-50 dark:border-brand-500/50 dark:text-brand-200 dark:hover:bg-brand-700/30">
      <UserPlus className="h-3.5 w-3.5" /> {label}
    </button>
  );

  return (
    <DetailBody>
      <SectionCard title="Agentes" description="Personas que atienden las conversaciones de este canal." icon={UserPlus}>
        {assignedUserIds.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">Aún no hay agentes asignados.</p>
        ) : (
          <div className="space-y-2">
            {collaborators.filter((c) => c.type === "user").map((c) => {
              const agent = agents.find((a) => a.userId === c.referenceId);
              return (
                <Row
                  key={c.id}
                  avatar={<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100">{agent?.user.name.charAt(0).toUpperCase() || "?"}</span>}
                  title={agent?.user.name || "Usuario"}
                  subtitle={agent?.user.email}
                  onRemove={() => handleRemove(c.id)}
                />
              );
            })}
          </div>
        )}
        {availableAgents.length > 0 && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Agregar agente</p>
            <div className="flex flex-wrap gap-2">
              {availableAgents.map((a) => <AddChip key={a.userId} label={a.user.name} onClick={() => handleAdd("user", a.userId)} />)}
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Equipos" description="Los miembros de estos equipos también atienden este canal." icon={Users}>
        {assignedTeamIds.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">Aún no hay equipos asignados.</p>
        ) : (
          <div className="space-y-2">
            {collaborators.filter((c) => c.type === "team").map((c) => {
              const team = teams.find((t) => t.id === c.referenceId);
              return (
                <Row
                  key={c.id}
                  avatar={<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><Users className="h-4 w-4" /></span>}
                  title={team?.name || "Equipo"}
                  subtitle={team?.description}
                  onRemove={() => handleRemove(c.id)}
                />
              );
            })}
          </div>
        )}
        {availableTeams.length > 0 && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Agregar equipo</p>
            <div className="flex flex-wrap gap-2">
              {availableTeams.map((t) => <AddChip key={t.id} label={t.name} onClick={() => handleAdd("team", t.id)} />)}
            </div>
          </div>
        )}
      </SectionCard>
    </DetailBody>
  );
}
