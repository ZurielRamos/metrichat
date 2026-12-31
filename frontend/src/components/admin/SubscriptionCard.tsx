import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CreditCard, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { NumberField } from "@/components/ui/number-field";
import {
  BILLING_PERIODS,
  PERIOD_LABELS,
  adminAssignPlan,
  adminListPlans,
  formatUsd,
  getSubscription,
  quotePrice,
  type AdminPlansResponse,
  type BillingPeriod,
  type SubscriptionState,
} from "@/services/subscriptions";

const fieldClass =
  "w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";
const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "";

/** Plan pagado de una cuenta en el panel de superadmin: estado y asignación de un plan sin pago. */
export function SubscriptionCard({ tenantId, onChanged }: { tenantId: string; onChanged?: () => void }) {
  const [state, setState] = useState<SubscriptionState | null>(null);
  const [catalog, setCatalog] = useState<AdminPlansResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [planId, setPlanId] = useState("");
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [extraUsers, setExtraUsers] = useState<number | null>(0);

  const load = useCallback(async () => {
    try {
      setState(await getSubscription(tenantId));
    } catch {
      setState(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openAssign() {
    try {
      const c = catalog ?? (await adminListPlans());
      setCatalog(c);
      const current = state?.current;
      setPlanId(current?.planId ?? c.plans.find((p) => p.isActive)?.id ?? "");
      setPeriod(current?.period ?? "monthly");
      setExtraUsers(current?.extraUsers ?? 0);
      setOpen(true);
    } catch {
      /* el interceptor ya avisó */
    }
  }

  const plan = catalog?.plans.find((p) => p.id === planId);
  const quote = useMemo(() => (plan && catalog ? quotePrice(plan, period, extraUsers ?? 0, catalog.discounts) : null), [plan, catalog, period, extraUsers]);

  async function assign() {
    if (!plan) return;
    setBusy(true);
    try {
      setState(await adminAssignPlan(tenantId, { planId: plan.id, period, extraUsers: extraUsers ?? 0 }));
      toast.success(`Plan ${plan.name} asignado`);
      setOpen(false);
      onChanged?.();
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setBusy(false);
    }
  }

  const current = state?.current;

  return (
    <div className="bg-card rounded-xl border border-border p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-muted-foreground" /> Plan pagado
          </h3>
          {loading ? (
            <p className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando...
            </p>
          ) : current ? (
            <p className="mt-2 text-xs text-muted-foreground">
              <span className="rounded-full border border-green-200 bg-green-50 px-2 py-0.5 font-medium text-green-700">{current.plan.name}</span>{" "}
              {PERIOD_LABELS[current.period]} · {current.plan.maxUsers + current.extraUsers} usuarios
              {current.extraUsers ? ` (${current.extraUsers} adicionales)` : ""} · vence el {fmtDate(state?.endsAt ?? current.endsAt)} ·{" "}
              {current.source === "mercadopago" ? "pagado con Mercado Pago" : "asignado desde el admin"}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">Sin plan pagado.</p>
          )}
        </div>
        {!loading && (
          <button type="button" onClick={openAssign} className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700">
            {current ? "Cambiar o renovar plan" : "Asignar plan"}
          </button>
        )}
      </div>

      <AnimatePresence>
        {open && catalog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
            onClick={() => !busy && setOpen(false)}
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                void assign();
              }}
              className="w-full max-w-md rounded-3xl bg-card shadow-2xl border border-border"
            >
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <h3 className="text-lg font-extrabold text-foreground tracking-tight">Asignar plan</h3>
                <button type="button" onClick={() => setOpen(false)} className="text-muted-foreground" aria-label="Cerrar">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-4 p-6">
                <div>
                  <label htmlFor="assign-plan" className="block text-sm font-medium text-foreground mb-1.5">Plan</label>
                  <select id="assign-plan" value={planId} onChange={(e) => setPlanId(e.target.value)} className={fieldClass}>
                    {catalog.plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {formatUsd(p.priceUsd)}/mes · {p.maxUsers} usuarios{p.isActive ? "" : " (inactivo)"}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="block text-sm font-medium text-foreground mb-1.5">Período</span>
                  <div className="grid grid-cols-2 gap-2">
                    {BILLING_PERIODS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={period === p}
                        onClick={() => setPeriod(p)}
                        className={`rounded-full border px-4 py-2.5 text-sm font-medium ${period === p ? "border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-700/30 dark:text-brand-100" : "border-border text-foreground hover:bg-muted"}`}
                      >
                        {PERIOD_LABELS[p]}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="assign-extra" className="block text-sm font-medium text-foreground mb-1.5">Usuarios adicionales</label>
                  <NumberField id="assign-extra" decimals={0} min={0} max={100} value={extraUsers} onChange={setExtraUsers} className={fieldClass} />
                  {plan && <p className="mt-1 text-xs text-muted-foreground">Total: {plan.maxUsers + (extraUsers ?? 0)} usuarios ({formatUsd(plan.extraUserPriceUsd)} por usuario adicional al mes)</p>}
                </div>
                {quote && (
                  <div className="rounded-lg bg-muted/60 p-3 text-sm">
                    <p className="flex justify-between">
                      <span className="text-muted-foreground">Valor del período</span>
                      <strong className="text-foreground">{formatUsd(quote.totalUsd)}</strong>
                    </p>
                    {quote.discountPercent > 0 && <p className="mt-1 text-xs text-green-600">Incluye {quote.discountPercent}% de descuento ({formatUsd(quote.perMonthUsd)} al mes)</p>}
                    <p className="mt-2 text-xs text-muted-foreground">
                      Se asigna sin cobro (pago por fuera o cortesía). Si la cuenta ya tiene este mismo plan, el período se suma al final; si es otro plan, empieza hoy y reemplaza al actual.
                    </p>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
                <button type="button" onClick={() => setOpen(false)} className="rounded-full px-5 py-2.5 text-sm text-muted-foreground hover:bg-muted">
                  Cancelar
                </button>
                <button type="submit" disabled={!plan || busy} className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30">
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Asignar plan
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
