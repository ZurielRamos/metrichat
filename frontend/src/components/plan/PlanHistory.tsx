import { Link, useParams } from "react-router-dom";
import { History } from "lucide-react";
import { PERIOD_LABELS, formatCop, formatUsd, type SubscriptionHistory } from "@/services/subscriptions";

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "—";
const BADGES: Record<string, { label: string; cls: string }> = {
  active: { label: "Vigente", cls: "bg-green-500/15 text-green-600" },
  scheduled: { label: "Programado", cls: "bg-brand-500/15 text-brand-600" },
  expired: { label: "Terminado", cls: "bg-muted text-muted-foreground" },
  replaced: { label: "Reemplazado", cls: "bg-muted text-muted-foreground" },
  failed: { label: "No se completó", cls: "bg-red-500/15 text-red-600" },
  paid: { label: "Pagado", cls: "bg-green-500/15 text-green-600" },
};

type Row = { id: string; date: string; concept: string; detail: string; amount: string; method: string; status: string };

/** Historial de pagos de la cuenta: períodos del plan y compras de créditos. Los movimientos de créditos están en /creditos. */
export function PlanHistory({ history }: { history: SubscriptionHistory | null }) {
  const { slug } = useParams();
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


  return (
    <section className="rounded-2xl border border-border bg-card p-5" aria-labelledby="historial-titulo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="historial-titulo" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <History className="h-4 w-4 text-muted-foreground" /> Historial
        </h2>
        <Link to={`/${slug}/creditos`} className="text-xs font-semibold text-brand-700 hover:underline dark:text-brand-200">
          Ver movimientos de créditos
        </Link>
      </div>
      {rows.length === 0 ? (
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
      )}
    </section>
  );
}
