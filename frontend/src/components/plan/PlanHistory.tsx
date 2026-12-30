import { useCallback, useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import {
  PERIOD_LABELS,
  formatCop,
  formatUsd,
  getCreditMovements,
  type CreditMovement,
  type SubscriptionHistory,
} from "@/services/subscriptions";

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

const BADGES: Record<string, { label: string; cls: string }> = {
  active: { label: "Vigente", cls: "bg-green-500/15 text-green-600" },
  scheduled: { label: "Programado", cls: "bg-brand-500/15 text-brand-600" },
  expired: { label: "Terminado", cls: "bg-muted text-muted-foreground" },
  replaced: { label: "Reemplazado", cls: "bg-muted text-muted-foreground" },
  failed: { label: "No se completó", cls: "bg-red-500/15 text-red-600" },
  paid: { label: "Pagado", cls: "bg-green-500/15 text-green-600" },
};

type Row = { id: string; date: string; concept: string; detail: string; amount: string; method: string; status: string };

/** Historial de la cuenta: pagos y períodos del plan, compras de créditos y movimientos de créditos. */
export function PlanHistory({ tenantId, history }: { tenantId: string; history: SubscriptionHistory | null }) {
  const [tab, setTab] = useState<"pagos" | "creditos">("pagos");
  const [moves, setMoves] = useState<CreditMovement[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingMoves, setLoadingMoves] = useState(false);

  const loadMoves = useCallback(
    async (offset: number) => {
      setLoadingMoves(true);
      try {
        const r = await getCreditMovements(tenantId, offset, 20);
        setMoves((m) => (offset === 0 ? r.data : [...m, ...r.data]));
        setTotal(r.total);
      } catch {
        /* el interceptor ya avisó */
      } finally {
        setLoadingMoves(false);
      }
    },
    [tenantId],
  );

  useEffect(() => {
    if (tab === "creditos" && moves.length === 0) void loadMoves(0);
  }, [tab, moves.length, loadMoves]);

  const now = Date.now();
  const rows: Row[] = [
    ...(history?.subscriptions ?? []).map((s) => ({
      id: s.id,
      date: s.createdAt,
      concept: `Plan ${s.plan.name} · ${PERIOD_LABELS[s.period]}`,
      detail: `${fmtDate(s.startsAt)} al ${fmtDate(s.endsAt)}${s.extraUsers ? ` · ${s.extraUsers} usuario${s.extraUsers === 1 ? "" : "s"} adicional${s.extraUsers === 1 ? "" : "es"}` : ""}`,
      amount: `${formatUsd(s.priceUsd)}${s.amountCop ? ` · ${formatCop(s.amountCop)}` : ""}`,
      method: s.source !== "mercadopago" ? "Activado por Metri.chat" : s.autoRenewalId ? "Renovación automática" : "Mercado Pago",
      status: s.status === "active" && s.startsAt && new Date(s.startsAt).getTime() > now ? "scheduled" : s.status,
    })),
    ...(history?.purchases ?? []).map((p) => ({
      id: p.id,
      date: p.createdAt,
      concept: `Paquete: ${p.name}`,
      detail: `${p.credits.toLocaleString("es-CO")} créditos adicionales`,
      amount: `${formatUsd(p.priceUsd)} · ${formatCop(p.amountCop)}`,
      method: "Mercado Pago",
      status: p.status,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const visibleMoves = moves.filter((m) => Math.abs(m.amount) > 0);

  return (
    <section className="rounded-2xl border border-border bg-card p-5" aria-labelledby="historial-titulo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="historial-titulo" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <History className="h-4 w-4 text-muted-foreground" /> Historial
        </h2>
        <div className="inline-flex rounded-lg border border-border p-0.5" role="tablist">
          {(
            [
              ["pagos", "Pagos y períodos"],
              ["creditos", "Movimientos de créditos"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === id ? "bg-brand-600 text-white" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "pagos" ? (
        rows.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Aún no hay pagos.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Fecha</th>
                  <th className="py-2 pr-3 font-medium">Concepto</th>
                  <th className="py-2 pr-3 font-medium">Valor</th>
                  <th className="py-2 pr-3 font-medium">Medio</th>
                  <th className="py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const badge = BADGES[r.status] ?? { label: r.status, cls: "bg-muted text-muted-foreground" };
                  return (
                    <tr key={r.id} className="border-b border-border last:border-0 align-top">
                      <td className="py-3 pr-3 whitespace-nowrap text-muted-foreground">{fmtDate(r.date)}</td>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-foreground">{r.concept}</p>
                        <p className="text-xs text-muted-foreground">{r.detail}</p>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">{r.amount}</td>
                      <td className="py-3 pr-3 whitespace-nowrap text-muted-foreground">{r.method}</td>
                      <td className="py-3">
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="mt-4">
          {loadingMoves && moves.length === 0 ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-brand-500" />
          ) : visibleMoves.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no hay movimientos.</p>
          ) : (
            <ul className="divide-y divide-border">
              {visibleMoves.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-foreground">{m.description || m.source || "Movimiento"}</p>
                    <p className="text-xs text-muted-foreground">{fmtDateTime(m.createdAt)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`font-semibold ${m.amount > 0 ? "text-green-600" : "text-foreground"}`}>
                      {m.amount > 0 ? "+" : ""}
                      {Math.round(m.amount).toLocaleString("es-CO")}
                    </p>
                    <p className="text-xs text-muted-foreground">Saldo: {Math.round(m.balanceAfter).toLocaleString("es-CO")}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {moves.length < total && (
            <button
              type="button"
              onClick={() => loadMoves(moves.length)}
              disabled={loadingMoves}
              className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              {loadingMoves ? "Cargando..." : "Ver más movimientos"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
