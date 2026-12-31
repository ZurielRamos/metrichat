import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { LifeBuoy } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { tenantRoleLabel } from "@/lib/tenantRoles";

interface ActivityEntry {
  id: string;
  actorLabel: string | null;
  actorRole: string | null;
  viaPlatform: boolean;
  action: string;
  targetType: string;
  ip: string | null;
  createdAt: string;
  metadata: { method?: string; route?: string; outcome?: "ok" | "error"; fields?: string[] } | null;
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
    <div className="bg-card rounded-xl border border-border overflow-hidden">
      <div className="px-5 py-4 border-b border-border flex items-center gap-2">
        <LifeBuoy className="h-4 w-4 text-brand-600" />
        <h2 className="text-sm font-semibold text-foreground">Actividad de soporte</h2>
      </div>
      <div className="p-5">
        <p className="text-xs text-muted-foreground mb-4">
          Cambios que hizo el equipo de soporte de la plataforma en esta cuenta, con quién los hizo y cuándo.
        </p>
        {items.length === 0 && !loading && <p className="text-sm text-muted-foreground">No hay actividad de soporte registrada.</p>}
        <ul className="divide-y divide-border">
          {items.map((e) => (
            <li key={e.id} className="py-2.5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm text-foreground truncate">
                  {e.actorLabel ?? "Soporte"}
                  <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 font-medium">
                    {ROLE_LABELS[e.actorRole ?? ""] ?? tenantRoleLabel(e.actorRole)}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {e.action === "platform.read" ? "Consultó" : "Modificó"} · {e.targetType}
                  {e.metadata?.route ? ` · ${e.metadata.method} ${e.metadata.route.replace(/^\/api/, "")}` : ""}
                  {e.metadata?.outcome === "error" ? " · falló" : ""}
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
            className="mt-3 text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50"
          >
            {loading ? "Cargando..." : "Ver más"}
          </button>
        )}
      </div>
    </div>
  );
}
