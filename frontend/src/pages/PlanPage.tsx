import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Check, CheckCircle2, Clock, Loader2, ShieldCheck, Users, XCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NumberField } from "@/components/ui/number-field";
import { salesWhatsappUrl } from "@/services/signup";
import {
  BILLING_PERIODS,
  PERIOD_LABELS,
  formatCop,
  formatUsd,
  getCatalog,
  getQuote,
  getSubscription,
  quotePrice,
  startCheckout,
  verifyPayment,
  type BillingPeriod,
  type Catalog,
  type ExchangeRate,
  type SubscriptionState,
} from "@/services/subscriptions";

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }) : "";

type ReturnState = "checking" | "approved" | "pending" | "failed" | null;

/** Planes de la cuenta: elegir plan, período y usuarios, y pagar con Mercado Pago. */
export function PlanPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, refreshUser } = useAuth();
  const membership = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = membership?.tenantId ?? "";
  const canBuy = !!user?.isSuperAdmin || membership?.role === "owner" || membership?.role === "admin";

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [state, setState] = useState<SubscriptionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<BillingPeriod>("annual");
  const [planId, setPlanId] = useState<string | null>(null);
  const [extraUsers, setExtraUsers] = useState<number | null>(0);
  const [cop, setCop] = useState<{ amountCop: number; rate: ExchangeRate } | null>(null);
  const [paying, setPaying] = useState(false);
  const [returnState, setReturnState] = useState<ReturnState>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tenantId) return;
    Promise.all([getCatalog(tenantId), getSubscription(tenantId)])
      .then(([c, s]) => {
        setCatalog(c);
        setState(s);
        if (s.current) {
          setPlanId(s.current.planId);
          setPeriod(s.current.period);
          setExtraUsers(s.current.extraUsers);
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [tenantId]);

  // Vuelta desde Mercado Pago: se confirma el pago sin esperar la notificación.
  useEffect(() => {
    if (!tenantId || params.get("pago") !== "resultado") return;
    const paymentId = params.get("payment_id") || params.get("collection_id");
    const mpStatus = params.get("status") || params.get("collection_status");
    const clear = () => setParams({}, { replace: true });
    if (!paymentId || paymentId === "null") {
      setReturnState(mpStatus === "failure" || mpStatus === "rejected" ? "failed" : "pending");
      clear();
      return;
    }
    setReturnState("checking");
    verifyPayment(tenantId, paymentId)
      .then(async (s) => {
        setState(s);
        const ok = s.current?.status === "active" && s.current.source === "mercadopago";
        setReturnState(ok ? "approved" : mpStatus === "rejected" || s.lastPending?.status === "failed" ? "failed" : "pending");
        if (ok) await refreshUser();
      })
      .catch(() => setReturnState("pending"))
      .finally(clear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const plan = catalog?.plans.find((p) => p.id === planId) ?? null;
  const quote = useMemo(
    () => (plan && catalog ? quotePrice(plan, period, extraUsers ?? 0, catalog.discounts) : null),
    [plan, catalog, period, extraUsers],
  );

  // Valor en pesos con la tasa del momento (se cobra en COP).
  useEffect(() => {
    setCop(null);
    if (!plan || !tenantId) return;
    const t = setTimeout(() => {
      getQuote(tenantId, plan.id, period, extraUsers ?? 0)
        .then((q) => setCop({ amountCop: q.amountCop, rate: q.rate }))
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [plan, period, extraUsers, tenantId]);

  async function pay() {
    if (!plan) return;
    setPaying(true);
    try {
      const { checkoutUrl } = await startCheckout(tenantId, { planId: plan.id, period, extraUsers: extraUsers ?? 0 });
      window.location.assign(checkoutUrl);
    } catch {
      setPaying(false); // el interceptor ya mostró el motivo
    }
  }

  function choose(id: string) {
    setPlanId(id);
    setTimeout(() => summaryRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  const current = state?.current;
  const annualDiscount = catalog?.discounts.annual ?? 0;

  return (
    <div className="h-full overflow-auto pb-10">
      <div className="mx-auto max-w-6xl px-1">
        <div className="pt-4 text-center">
          <h1 className="text-2xl font-bold text-foreground">Elige tu plan</h1>
          <p className="mt-1 text-sm text-muted-foreground">Precio por cuenta en dólares. Pagas en pesos colombianos con la tasa del día, con tarjeta, PSE, Nequi o efectivo.</p>
        </div>

        {returnState && (
          <div
            role="status"
            className={`mx-auto mt-5 flex max-w-2xl items-start gap-3 rounded-xl border p-4 text-sm ${
              returnState === "approved"
                ? "border-green-500/30 bg-green-500/10"
                : returnState === "failed"
                  ? "border-red-500/30 bg-red-500/10"
                  : "border-amber-500/30 bg-amber-500/10"
            }`}
          >
            {returnState === "checking" && <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-brand-500" />}
            {returnState === "approved" && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />}
            {returnState === "pending" && <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />}
            {returnState === "failed" && <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />}
            <p className="text-foreground">
              {returnState === "checking" && "Estamos confirmando tu pago con Mercado Pago..."}
              {returnState === "approved" && (
                <>
                  <strong>¡Pago recibido!</strong> Tu plan {current?.plan.name} está activo hasta el {fmtDate(state?.endsAt)}.
                </>
              )}
              {returnState === "pending" && (
                <>
                  <strong>Tu pago está en proceso.</strong> Si pagaste en efectivo o por PSE puede tardar unos minutos. Activaremos tu plan apenas Mercado Pago lo confirme.
                </>
              )}
              {returnState === "failed" && (
                <>
                  <strong>El pago no se completó.</strong> No se hizo ningún cobro. Puedes intentarlo de nuevo con otro medio de pago.
                </>
              )}
            </p>
          </div>
        )}

        {current && returnState !== "approved" && (
          <p className="mx-auto mt-5 max-w-2xl rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">
            Tu plan actual es <strong className="text-foreground">{current.plan.name}</strong> ({PERIOD_LABELS[current.period].toLowerCase()}), activo hasta el{" "}
            {fmtDate(state?.endsAt)}. Si pagas el mismo plan, el tiempo se suma al final.
          </p>
        )}

        {/* Período */}
        <div className="mt-6 flex justify-center">
          <div className="inline-flex flex-wrap justify-center gap-1 rounded-full border border-border bg-card p-1" role="radiogroup" aria-label="Período de pago">
            {BILLING_PERIODS.map((p) => {
              const d = catalog?.discounts[p] ?? 0;
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={period === p}
                  onClick={() => setPeriod(p)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${period === p ? "bg-brand-600 text-white" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {PERIOD_LABELS[p]}
                  {d > 0 && <span className={`ml-1 text-xs ${period === p ? "text-white/80" : "text-green-600"}`}>-{d}%</span>}
                </button>
              );
            })}
          </div>
        </div>
        {period !== "annual" && annualDiscount > 0 && <p className="mt-2 text-center text-xs text-muted-foreground">Con el plan anual ahorras {annualDiscount}%.</p>}

        {/* Planes */}
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {catalog?.plans.map((p) => {
            const q = p.prices[period];
            const selected = p.id === planId;
            const isCurrent = current?.planId === p.id;
            return (
              <div
                key={p.id}
                className={`relative flex flex-col rounded-2xl border bg-card p-5 transition-shadow ${selected ? "border-brand-600 shadow-lg ring-2 ring-brand-600/20" : "border-border"}`}
              >
                {p.isPopular && <span className="absolute -top-3 left-5 rounded-full bg-accent-500 px-3 py-0.5 text-xs font-semibold text-white">Más popular</span>}
                <h2 className="text-lg font-bold text-foreground">{p.name}</h2>
                <p className="mt-1 min-h-10 text-sm text-muted-foreground">{p.description}</p>
                <p className="mt-4">
                  <span className="text-3xl font-extrabold text-foreground">{formatUsd(q.perMonthUsd)}</span>
                  <span className="text-sm text-muted-foreground"> / mes</span>
                </p>
                <p className="mt-1 min-h-4 text-xs text-muted-foreground">
                  {q.months > 1 ? `${formatUsd(q.totalUsd)} cada ${q.months} meses · ahorras ${formatUsd(q.savingsUsd)}` : "Pago mes a mes"}
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-sm">
                  <li className="flex gap-2">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                    <span>
                      {p.maxUsers} usuarios incluidos <span className="text-muted-foreground">(+{formatUsd(p.extraUserPriceUsd)}/mes por usuario adicional)</span>
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> {p.creditsPerMonth.toLocaleString("es-CO")} créditos al mes
                  </li>
                  {p.perks.map((perk) => (
                    <li key={perk} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> {perk}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => choose(p.id)}
                  className={`mt-5 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${selected ? "bg-brand-600 text-white" : "border border-brand-600 text-brand-700 hover:bg-brand-50 dark:text-brand-100 dark:hover:bg-brand-700/30"}`}
                >
                  {selected ? "Seleccionado" : isCurrent ? "Renovar este plan" : `Elegir ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Resumen y pago */}
        {plan && quote && (
          <div ref={summaryRef} className="mx-auto mt-6 max-w-2xl rounded-2xl border border-border bg-card p-5">
            <h2 className="text-base font-semibold text-foreground">
              {plan.name} · {PERIOD_LABELS[period]}
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="extra-users" className="block text-sm font-medium text-foreground mb-1.5">Usuarios adicionales</label>
                <NumberField
                  id="extra-users"
                  decimals={0}
                  min={0}
                  max={100}
                  value={extraUsers}
                  onChange={setExtraUsers}
                  className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Total: {plan.maxUsers + (extraUsers ?? 0)} usuarios · {formatUsd(plan.extraUserPriceUsd)} al mes por cada adicional
                </p>
              </div>
              <div className="rounded-xl bg-muted/60 p-4 text-sm">
                <p className="flex justify-between">
                  <span className="text-muted-foreground">Total en USD</span>
                  <strong className="text-foreground">{formatUsd(quote.totalUsd)}</strong>
                </p>
                {quote.discountPercent > 0 && (
                  <p className="mt-1 flex justify-between text-xs text-green-600">
                    <span>Descuento {quote.discountPercent}%</span>
                    <span>-{formatUsd(quote.savingsUsd)}</span>
                  </p>
                )}
                <p className="mt-2 flex justify-between border-t border-border pt-2">
                  <span className="text-muted-foreground">A pagar en pesos</span>
                  <strong className="text-foreground">{cop ? formatCop(cop.amountCop) : <Loader2 className="inline h-4 w-4 animate-spin" />}</strong>
                </p>
                {cop && (
                  <p className="mt-1 text-right text-[11px] text-muted-foreground">
                    1 USD = {formatCop(cop.rate.copPerUsd)} ({cop.rate.source === "trm" ? "TRM oficial" : "tasa del mercado"})
                  </p>
                )}
              </div>
            </div>

            {!canBuy ? (
              <p className="mt-4 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">Solo el propietario o un administrador de la cuenta puede comprar el plan.</p>
            ) : state?.paymentsEnabled ? (
              <>
                <button
                  type="button"
                  onClick={pay}
                  disabled={paying || !cop}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#009ee3] px-4 py-3 text-sm font-semibold text-white hover:bg-[#008ccb] disabled:opacity-60"
                >
                  {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  {paying ? "Llevándote a Mercado Pago..." : `Pagar ${cop ? formatCop(cop.amountCop) : ""} con Mercado Pago`}
                </button>
                <p className="mt-2 text-center text-xs text-muted-foreground">El pago se procesa en Mercado Pago. Tu plan se activa apenas se confirme.</p>
              </>
            ) : (
              <a
                href={salesWhatsappUrl(`Hola, quiero el plan ${plan.name} ${PERIOD_LABELS[period].toLowerCase()} para la cuenta ${membership?.tenant.name ?? slug}.`)}
                target="_blank"
                rel="noopener"
                className="mt-5 flex w-full items-center justify-center rounded-lg bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Escríbenos por WhatsApp para activarlo
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
