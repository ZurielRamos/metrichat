import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { LifeBuoy } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { Pill, SectionCard, btnSecondary } from "@/components/ui/module-ui";

interface ActivityEntry {
  id: string;
  actorLabel: string | null;
  actorRole: string | null;
  viaPlatform: boolean;
  action: string;
  targetType: string;
  ip: string | null;
  createdAt: string;
  metadata: { method?: string; route?: string; outcome?: "ok" | "error"; fields?: string[]; reason?: string } | null;
}

const PAGE = 20;

const ROLE_LABELS: Record<string, string> = {
  support: "Soporte",
  platform_owner: "Plataforma",
  platform_support: "Soporte",
};

/** Qué hizo el personal de la plataforma (soporte) dentro de la cuenta. Solo propietario y administradores. */
export function ActivityCard() {
  const { slug } = useParams();
  const { user } = useAuth();
  const membership = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = membership?.tenantId;
  const canSee = membership?.role === "owner" || membership?.role === "admin";
  const [items, setItems] = useState<ActivityEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = (offset: number) => {
    if (!tenantId) return;
    setLoading(true);
    api
      .get<{ data: ActivityEntry[]; total: number }>(`/tenants/${tenantId}/activity`, {
        params: { platformOnly: true, limit: PAGE, offset },
      })
      .then(({ data }) => {
        setItems((prev) => (offset === 0 ? data.data : [...prev, ...data.data]));
        setTotal(data.total);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (canSee) load(0);
  }, [tenantId, canSee]);

  if (!canSee) return null;

  return (
    <SectionCard
      icon={LifeBuoy}
      title="Actividad de soporte"
      description="Cambios que hizo el equipo de soporte de la plataforma en esta cuenta, con quién los hizo y cuándo."
    >
      <div>
        {items.length === 0 && !loading && <p className="text-sm text-muted-foreground">No hay actividad de soporte registrada.</p>}
        <ul className="divide-y divide-border">
          {items.map((e) => (
            <li key={e.id} className="py-2.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm text-foreground truncate">
                  {e.actorLabel ?? "Soporte"}
                  <Pill tone="info" className="ml-2">
                    {ROLE_LABELS[e.actorRole ?? ""] ?? tenantRoleLabel(e.actorRole)}
                  </Pill>
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {e.action === "platform.support_entered" ? (
                    <>Entró a la cuenta{e.metadata?.reason ? ` · «${e.metadata.reason}»` : ""}</>
                  ) : (
                    <>
                      {e.action === "platform.read" ? "Consultó" : "Modificó"} · {e.targetType}
                      {e.metadata?.route ? ` · ${e.metadata.method} ${e.metadata.route.replace(/^\/api/, "")}` : ""}
                      {e.metadata?.outcome === "error" ? " · falló" : ""}
                    </>
                  )}
                </p>
              </div>
              <time className="text-xs text-muted-foreground shrink-0">{new Date(e.createdAt).toLocaleString("es-CO")}</time>
            </li>
          ))}
        </ul>
        {items.length < total && (
          <button
            onClick={() => load(items.length)}
            disabled={loading}
            className={`${btnSecondary} mt-3`}
          >
            {loading ? "Cargando..." : "Ver más"}
          </button>
        )}
      </div>
    </SectionCard>
  );
}
