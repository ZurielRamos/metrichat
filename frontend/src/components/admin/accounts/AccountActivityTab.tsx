import { useCallback, useEffect, useState } from "react";
import { Activity, LifeBuoy, Loader2, LogIn, Pencil, Power, Sparkles, Trash2 } from "lucide-react";
import { FilterChips, SectionCard, btnSecondary } from "@/components/ui/module-ui";
import { accounts, type ActivityEntry } from "@/services/accounts";
import { fmtDate } from "@/services/people";
import { cn } from "@/lib/utils";

type Source = "panel" | "support";

const FIELD_LABELS: Record<string, string> = { name: "nombre", maxAgents: "cupo de usuarios", isDev: "cuenta de desarrollo", isActive: "estado", slug: "dirección" };

const PANEL_LABELS: Record<string, string> = {
  "tenant.create": "Creó la cuenta",
  "tenant.update": "Cambió los datos de la cuenta",
  "tenant.activated": "Reactivó la cuenta",
  "tenant.deactivated": "Inhabilitó la cuenta",
  "tenant.delete": "Eliminó la cuenta",
  "tenant.support_entered": "Entró a la cuenta como soporte",
  "billing.plan.create": "Creó el plan de créditos mensuales",
  "billing.plan.update": "Cambió los créditos mensuales",
  "billing.recharge": "Cargó créditos",
  "billing.costs.update": "Cambió un costo de consumo",
  "billing.model.update": "Cambió el modelo de IA",
};

const iconOf = (action: string) =>
  action === "tenant.support_entered" || action === "platform.support_entered"
    ? LogIn
    : action === "tenant.delete"
      ? Trash2
      : action.startsWith("tenant.activated") || action.startsWith("tenant.deactivated")
        ? Power
        : action.startsWith("billing.")
          ? Sparkles
          : action === "platform.read"
            ? Activity
            : Pencil;

const fmtValue = (v: unknown) => (typeof v === "boolean" ? (v ? "sí" : "no") : v === null || v === undefined || v === "" ? "—" : String(v));

function describe(e: ActivityEntry): { title: string; detail?: string } {
  const m = e.metadata ?? {};
  if (e.action === "platform.support_entered") return { title: "Entró a la cuenta como soporte", detail: m.reason ? `«${m.reason}»` : undefined };
  if (e.action === "platform.write" || e.action === "platform.read") {
    const verb = e.action === "platform.read" ? "Consultó" : "Modificó";
    const route = m.route ? ` · ${m.method} ${String(m.route).replace(/^\/api/, "")}` : "";
    return { title: `${verb} ${e.targetType}`, detail: `${route.replace(/^ · /, "")}${m.outcome === "error" ? " · falló" : ""}` || undefined };
  }
  const title = PANEL_LABELS[e.action] ?? e.action;
  if (m.reason) return { title, detail: `«${m.reason}»` };
  if (e.action === "tenant.update" && m.changes && typeof m.changes === "object") {
    const parts = Object.entries(m.changes as Record<string, any>).map(([k, v]) =>
      v && typeof v === "object" && "to" in v ? `${FIELD_LABELS[k] ?? k}: ${fmtValue(v.from)} → ${fmtValue(v.to)}` : `${FIELD_LABELS[k] ?? k}: ${fmtValue(v)}`,
    );
    return { title, detail: parts.join(" · ") || undefined };
  }
  if (e.action === "tenant.create") return { title, detail: [m.slug && `/${m.slug}`, m.ownerEmail && `propietario ${m.ownerEmail}`].filter(Boolean).join(" · ") || undefined };
  if (e.action === "billing.recharge" && m.amount) return { title, detail: `+${Number(m.amount).toLocaleString("es-CO")} créditos` };
  if (e.action === "billing.costs.update") return { title, detail: `${m.costAction}: ${m.cost ?? "valor general"}` };
  if (e.action === "billing.model.update") return { title, detail: m.model || "modelo general" };
  if ((e.action === "billing.plan.update" || e.action === "billing.plan.create") && (m.changes || m.monthlyCredits !== undefined)) {
    const c = m.changes ?? m;
    return { title, detail: [c.monthlyCredits !== undefined && `${Number(c.monthlyCredits).toLocaleString("es-CO")} por mes`, c.rollover !== undefined && `acumular: ${fmtValue(c.rollover)}`].filter(Boolean).join(" · ") || undefined };
  }
  return { title };
}

/**
 * Actividad del equipo de la plataforma sobre la cuenta: cambios hechos desde el panel y lo que se
 * hizo dentro de la cuenta como soporte (entradas y modificaciones).
 */
export function AccountActivityTab({ tenantId }: { tenantId: string }) {
  const [source, setSource] = useState<Source>("panel");
  const [items, setItems] = useState<ActivityEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    (p: number, src: Source) => {
      setLoading(true);
      accounts
        .activity(tenantId, src, p)
        .then((r) => {
          setItems((prev) => (p === 1 ? r.data : [...prev, ...r.data]));
          setTotal(r.total);
          setPage(p);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    },
    [tenantId],
  );
  useEffect(() => {
    setItems([]);
    load(1, source);
  }, [load, source]);

  return (
    <SectionCard
      title="Actividad"
      description={source === "panel" ? "Cambios que hizo el equipo de la plataforma sobre la cuenta desde el panel." : "Entradas y cambios del equipo de la plataforma dentro de la cuenta. El propietario también los ve."}
      icon={source === "panel" ? Activity : LifeBuoy}
    >
      <div className="mb-4">
        <FilterChips<Source>
          value={source}
          onChange={setSource}
          options={[
            { value: "panel", label: "Desde el panel" },
            { value: "support", label: "Dentro de la cuenta" },
          ]}
        />
      </div>
      {items.length === 0 && !loading ? (
        <p className="text-sm text-muted-foreground">Todavía no hay actividad registrada.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((e) => {
            const Icon = iconOf(e.action);
            const d = describe(e);
            const danger = e.action === "tenant.delete" || e.action === "tenant.deactivated";
            return (
              <li key={e.id} className="flex gap-3">
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", danger ? "bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400" : "bg-muted text-muted-foreground")}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{d.title}</p>
                  {d.detail && <p className="mt-0.5 break-words text-sm text-muted-foreground">{d.detail}</p>}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {fmtDate(e.createdAt, true)}
                    {e.actorLabel ? ` · ${e.actorLabel}` : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {loading && <Loader2 className="mx-auto mt-3 h-4 w-4 animate-spin text-muted-foreground" />}
      {!loading && items.length < total && (
        <button type="button" className={cn(btnSecondary, "mt-4")} onClick={() => load(page + 1, source)}>
          Ver más
        </button>
      )}
    </SectionCard>
  );
}
