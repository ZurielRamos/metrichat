import { useEffect, useState } from "react";
import { ArrowRight, Check, Loader2, Users } from "lucide-react";
import { api } from "@/services/api";
import { primaryButton } from "@/components/form-ui";
import { Callout, WizardIntro } from "./guide";

interface Member {
  id: string;
  userId: string;
  user: { id: string; name: string; email: string };
}

/**
 * Paso «Añadir agentes» de los canales que reciben conversaciones. Guarda a los elegidos como
 * colaboradores del canal; después se ajusta en la pestaña Colaboradores.
 */
export function AgentsStep({ inboxId, tenantId, onDone }: { inboxId: string; tenantId: string; onDone: () => void }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.get<Member[]>(`/tenants/${tenantId}/members`)
      .then(({ data }) => {
        if (!alive) return;
        setMembers(data);
        setSelected(new Set(data.map((m) => m.userId)));
      })
      .catch(() => alive && setMembers([]));
    return () => {
      alive = false;
    };
  }, [tenantId]);

  const toggle = (userId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    // Añadir un colaborador que ya existe no duplica nada, así que se puede reintentar.
    const results = await Promise.allSettled(
      [...selected].map((userId) => api.post(`/chats/inboxes/${inboxId}/collaborators`, { type: "user", referenceId: userId })),
    );
    setSaving(false);
    if (results.some((r) => r.status === "rejected")) {
      setError("No se pudo asignar a todas las personas. Inténtalo de nuevo o ajústalo después en la pestaña Colaboradores.");
      return;
    }
    onDone();
  };

  return (
    <div className="space-y-5">
      <WizardIntro
        Icon={Users}
        color="text-green-600"
        bg="bg-green-50 dark:bg-green-500/15"
        title="Elige quién atiende este canal"
        description="Las personas que marques verán y podrán responder las conversaciones que lleguen por este canal."
      />

      {members === null ? (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando equipo...
        </div>
      ) : members.length === 0 ? (
        <Callout title="Todavía no hay personas en tu equipo">
          <p>Puedes añadirlas más adelante desde la pestaña Colaboradores del canal.</p>
        </Callout>
      ) : (
        <div className="space-y-2" role="group" aria-label="Agentes del canal">
          {members.map((m) => {
            const on = selected.has(m.userId);
            return (
              <button
                key={m.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(m.userId)}
                className={`w-full flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-all ${on ? "border-brand-500 bg-brand-50/60 dark:bg-brand-500/10" : "border-border hover:border-brand-300"}`}
              >
                <span className="flex items-center gap-3">
                  <span className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">{m.user.name.charAt(0).toUpperCase()}</span>
                  <span>
                    <span className="block text-sm font-medium text-foreground">{m.user.name}</span>
                    <span className="block text-[11px] text-muted-foreground">{m.user.email}</span>
                  </span>
                </span>
                <span className={`h-5 w-5 rounded-md border-2 flex items-center justify-center ${on ? "border-brand-600 bg-brand-600" : "border-border"}`}>
                  {on && <Check className="h-3 w-3 text-white" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Callout title="Puedes cambiarlo cuando quieras">
        <p>Por defecto aparece todo el equipo marcado. Quita a quien no deba ver este canal; después puedes ajustarlo en la pestaña Colaboradores.</p>
      </Callout>

      {error && (
        <Callout tone="warn" title="No se pudo guardar">
          <p>{error}</p>
        </Callout>
      )}

      <button type="button" onClick={save} disabled={saving || members === null} className={primaryButton}>
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />}
        {saving ? "Guardando..." : "Continuar"}
      </button>
    </div>
  );
}
