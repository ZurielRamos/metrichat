import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, CreditCard, Loader2, Lock, Minus, Plus, Repeat, ShieldCheck, Sparkles, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { NumberField } from "@/components/ui/number-field";
import { salesWhatsappUrl } from "@/services/signup";
import {
  BILLING_PERIODS,
  PERIOD_LABELS,
  PERIOD_MONTHS,
  formatCop,
  formatUsd,
  getCatalog,
  getQuote,
  getSubscription,
  getSubscriptionHistory,
  quotePrice,
  startCheckout,
  type BillingPeriod,
  type Catalog,
  type ExchangeRate,
  type SubscriptionHistory,
  type SubscriptionState,
} from "@/services/subscriptions";

const MAX_EXTRA = 100;

function Section({ n, title, children, aside }: { n: number; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-3xl border border-border bg-card p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-base font-extrabold text-foreground">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span>
          {title}
        </h2>
        {aside}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * Checkout del plan: confirma plan, período, usuarios y forma de pago, con el resumen del pedido
 * al lado. El pago se hace en Mercado Pago (Checkout Pro para pago único, Suscripciones para
 * renovación automática).
 */
export function PlanCheckout() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const membership = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = membership?.tenantId ?? "";
  const canBuy = !!user?.isSuperAdmin || membership?.role === "owner" || membership?.role === "admin";

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [state, setState] = useState<SubscriptionState | null>(null);
  const [history, setHistory] = useState<SubscriptionHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [cop, setCop] = useState<{ amountCop: number; rate: ExchangeRate } | null>(null);
  const [paying, setPaying] = useState(false);

  const planKey = params.get("plan") ?? "";
  const period = (BILLING_PERIODS.includes(params.get("period") as BillingPeriod) ? params.get("period") : "annual") as BillingPeriod;
  const extraUsers = Math.min(MAX_EXTRA, Math.max(0, Math.floor(Number(params.get("users")) || 0)));
  const autoRenew = params.get("auto") === "1";

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (!tenantId) return;
    Promise.all([getCatalog(tenantId), getSubscription(tenantId), getSubscriptionHistory(tenantId).catch(() => null)])
      .then(([c, s, h]) => {
        setCatalog(c);
        setState(s);
        setHistory(h);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [tenantId]);

  const plan = catalog?.plans.find((p) => p.key === planKey) ?? null;
  const quote = useMemo(() => (plan && catalog ? quotePrice(plan, period, extraUsers, catalog.discounts) : null), [plan, catalog, period, extraUsers]);
  const canAutoRenew = !!state?.autoRenewEnabled;
  const useAutoRenew = autoRenew && canAutoRenew;

  // Total en pesos con la TRM del momento (lo que se cobra).
  useEffect(() => {
    setCop(null);
    if (!plan || !tenantId) return;
    const t = setTimeout(() => {
      getQuote(tenantId, plan.id, period, extraUsers)
        .then((q) => setCop({ amountCop: q.amountCop, rate: q.rate }))
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [plan, period, extraUsers, tenantId]);

  async function pay() {
    if (!plan || !cop) return;
    setPaying(true);
    try {
      const { checkoutUrl } = await startCheckout(tenantId, { planId: plan.id, period, extraUsers, autoRenew: useAutoRenew });
      window.location.assign(checkoutUrl);
    } catch {
      setPaying(false); // el interceptor ya mostró el motivo
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }
  if (!plan || !quote || !catalog) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-muted-foreground">Ese plan no está disponible.</p>
        <Link to={`/${slug}/plan`} className="rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          Ver los planes
        </Link>
      </div>
    );
  }

  const totalUsers = plan.maxUsers + extraUsers;
  const members = history?.members ?? null;
  const missingUsers = members !== null ? Math.max(0, members - totalUsers) : 0;
  const isCurrent = state?.current?.planId === plan.id;
  const baseUsd = Math.round(plan.priceUsd * quote.months * 100) / 100;
  const extraUsd = Math.round(extraUsers * plan.extraUserPriceUsd * quote.months * 100) / 100;

  return (
    <div className="h-full overflow-auto pb-12">
      <div className="mx-auto max-w-6xl px-1 pt-4">
        <button
          type="button"
          onClick={() => navigate(`/${slug}/plan`)}
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Volver a los planes
        </button>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-foreground">Finaliza tu compra</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isCurrent ? "Renueva tu plan o ajusta el período y los usuarios." : "Revisa tu plan, elige el período y la forma de pago."}
        </p>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-5">
            {/* 1. Plan */}
            <Section
              n={1}
              title="Tu plan"
              aside={
                <Link to={`/${slug}/plan`} className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-200">
                  Cambiar plan
                </Link>
              }
            >
              <div className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 ${plan.isPopular ? "bg-gradient-to-br from-brand-800 to-brand-900 text-white" : "bg-muted/50 text-foreground"}`}>
                <div>
                  <p className="flex items-center gap-2 text-xl font-extrabold">
                    {plan.name}
                    {plan.isPopular && <span className="rounded-full bg-accent-400 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-900">★ Más popular</span>}
                  </p>
                  <p className={`mt-1 text-sm ${plan.isPopular ? "text-brand-200" : "text-muted-foreground"}`}>{plan.description}</p>
                </div>
                <ul className={`space-y-1 text-sm ${plan.isPopular ? "text-brand-100" : "text-muted-foreground"}`}>
                  <li className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-accent-500" /> {plan.maxUsers} usuarios incluidos
                  </li>
                  <li className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-accent-500" /> {plan.creditsPerMonth.toLocaleString("es-CO")} créditos al mes
                  </li>
                </ul>
              </div>
            </Section>

            {/* 2. Período */}
            <Section n={2} title="Período de pago">
              <div className="grid gap-3 sm:grid-cols-2">
                {BILLING_PERIODS.map((p) => {
                  const q = quotePrice(plan, p, extraUsers, catalog.discounts);
                  const on = p === period;
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => update({ period: p })}
                      className={`relative rounded-2xl border-2 p-4 text-left transition ${on ? "border-accent-400 bg-accent-50 shadow-lg shadow-accent-500/15 dark:bg-accent-500/10" : "border-border hover:border-brand-300"}`}
                    >
                      <span className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-bold text-foreground">
                          {on && <Check className="h-4 w-4 text-accent-600" />}
                          {PERIOD_LABELS[p]}
                        </span>
                        {q.discountPercent > 0 && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">-{q.discountPercent}%</span>
                        )}
                      </span>
                      <span className="mt-2 block text-2xl font-extrabold text-foreground">
                        {formatUsd(q.perMonthUsd)}
                        <span className="text-sm font-medium text-muted-foreground"> /mes</span>
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {q.months > 1 ? `${formatUsd(q.totalUsd)} cada ${q.months} meses · ahorras ${formatUsd(q.savingsUsd)}` : "Pagas mes a mes"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Section>

            {/* 3. Usuarios */}
            <Section n={3} title="Usuarios">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-foreground">
                    {plan.maxUsers} incluidos en el plan + <strong>usuarios adicionales</strong>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatUsd(plan.extraUserPriceUsd)} al mes por cada usuario adicional</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => update({ users: String(Math.max(0, extraUsers - 1)) })}
                    disabled={extraUsers === 0}
                    aria-label="Quitar un usuario adicional"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-border text-foreground hover:bg-muted disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <NumberField
                    id="extra-users"
                    aria-label="Usuarios adicionales"
                    decimals={0}
                    min={0}
                    max={MAX_EXTRA}
                    value={extraUsers}
                    onChange={(v) => v != null && update({ users: String(Math.min(MAX_EXTRA, v)) })}
                    className="h-10 w-16 rounded-xl text-center text-base font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => update({ users: String(Math.min(MAX_EXTRA, extraUsers + 1)) })}
                    aria-label="Agregar un usuario adicional"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-border text-foreground hover:bg-muted"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                Total: <strong className="text-foreground">{totalUsers} usuarios</strong>
                {members !== null && ` · hoy tu cuenta tiene ${members}`}
              </p>
              {missingUsers > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
                  <span>
                    Conservas a tus {members} usuarios, pero no podrás invitar a nadie más hasta agregar {missingUsers} adicional{missingUsers === 1 ? "" : "es"}.
                  </span>
                  <button
                    type="button"
                    onClick={() => update({ users: String(extraUsers + missingUsers) })}
                    className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                  >
                    Agregar {missingUsers}
                  </button>
                </div>
              )}
            </Section>

            {/* 4. Forma de pago */}
            <Section n={4} title="Forma de pago">
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  role="radio"
                  aria-checked={!useAutoRenew}
                  onClick={() => update({ auto: null })}
                  className={`relative rounded-2xl border-2 p-4 text-left transition ${!useAutoRenew ? "border-brand-600 bg-brand-50 dark:bg-brand-700/20" : "border-border hover:border-brand-300"}`}
                >
                  <CreditCard className="h-5 w-5 text-brand-600" />
                  <span className="mt-2 block font-bold text-foreground">Pago único</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Pagas este período con tarjeta, PSE, Nequi o efectivo. Antes de que venza te recordamos renovar.
                  </span>
                  {!useAutoRenew && <Check className="absolute right-3 top-3 h-4 w-4 text-brand-600" />}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={useAutoRenew}
                  disabled={!canAutoRenew}
                  onClick={() => update({ auto: "1" })}
                  className={`relative rounded-2xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${useAutoRenew ? "border-brand-600 bg-brand-50 dark:bg-brand-700/20" : "border-border hover:border-brand-300"}`}
                >
                  <Repeat className="h-5 w-5 text-brand-600" />
                  <span className="mt-2 block font-bold text-foreground">Renovación automática</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {canAutoRenew
                      ? `Mercado Pago cobra a tu tarjeta ${period === "monthly" ? "cada mes" : `cada ${PERIOD_MONTHS[period]} meses`}. Puedes cancelarla cuando quieras.`
                      : "No disponible por ahora."}
                  </span>
                  {useAutoRenew && <Check className="absolute right-3 top-3 h-4 w-4 text-brand-600" />}
                </button>
              </div>
            </Section>
          </div>

          {/* Resumen del pedido */}
          <aside className="lg:sticky lg:top-4">
            <div className="rounded-3xl border border-border bg-card p-6 shadow-xl">
              <h2 className="text-base font-extrabold text-foreground">Resumen del pedido</h2>
              <dl className="mt-5 space-y-2.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">
                    Plan {plan.name} · {quote.months} {quote.months === 1 ? "mes" : "meses"}
                  </dt>
                  <dd className="text-foreground">{formatUsd(baseUsd)}</dd>
                </div>
                {extraUsers > 0 && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">
                      {extraUsers} usuario{extraUsers === 1 ? "" : "s"} adicional{extraUsers === 1 ? "" : "es"}
                    </dt>
                    <dd className="text-foreground">{formatUsd(extraUsd)}</dd>
                  </div>
                )}
                {quote.discountPercent > 0 && (
                  <div className="flex justify-between gap-3 text-emerald-600">
                    <dt>Descuento {PERIOD_LABELS[period].toLowerCase()} ({quote.discountPercent}%)</dt>
                    <dd>-{formatUsd(quote.savingsUsd)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3 border-t border-border pt-3 text-base">
                  <dt className="font-bold text-foreground">Total</dt>
                  <dd className="font-extrabold text-foreground">{formatUsd(quote.totalUsd)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">A pagar en pesos</dt>
                  <dd className="font-bold text-foreground">{cop ? formatCop(cop.amountCop) : <Loader2 className="inline h-4 w-4 animate-spin" />}</dd>
                </div>
                {cop && (
                  <p className="text-right text-[11px] text-muted-foreground">
                    1 USD = {formatCop(cop.rate.copPerUsd)} ({cop.rate.source === "trm" ? "TRM oficial" : "tasa del mercado"})
                  </p>
                )}
                {quote.months > 1 && <p className="text-xs text-muted-foreground">Equivale a {formatUsd(quote.perMonthUsd)} al mes.</p>}
              </dl>

              <ul className="mt-5 space-y-1.5 rounded-2xl bg-muted/50 p-4 text-xs text-muted-foreground">
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" /> {totalUsers} usuarios
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" /> {plan.creditsPerMonth.toLocaleString("es-CO")} créditos cada mes
                </li>
                {plan.perks.map((perk) => (
                  <li key={perk} className="flex gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" /> {perk}
                  </li>
                ))}
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-600" />
                  {useAutoRenew ? `Se renueva solo cada ${quote.months === 1 ? "mes" : `${quote.months} meses`}` : `Vigente por ${quote.months} ${quote.months === 1 ? "mes" : "meses"}`}
                </li>
              </ul>

              {!canBuy ? (
                <p className="mt-5 rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">Solo el propietario o un administrador de la cuenta puede comprar el plan.</p>
              ) : state?.paymentsEnabled ? (
                <>
                  <button
                    type="button"
                    onClick={pay}
                    disabled={paying || !cop}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#009ee3] px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#009ee3]/30 transition hover:-translate-y-0.5 hover:bg-[#008ccb] disabled:opacity-60 disabled:hover:translate-y-0"
                  >
                    {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    {paying ? "Llevándote a Mercado Pago..." : useAutoRenew ? "Suscribirme con Mercado Pago" : "Pagar con Mercado Pago"}
                  </button>
                  <p className="mt-3 flex items-start justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                    {useAutoRenew
                      ? "Autorizas tu tarjeta en Mercado Pago. El primer cobro se hace ahora y tu plan se activa apenas se confirme."
                      : "Pagas en Mercado Pago, de forma segura. Tu plan se activa apenas se confirme el pago."}
                  </p>
                </>
              ) : (
                <a
                  href={salesWhatsappUrl(`Hola, quiero el plan ${plan.name} ${PERIOD_LABELS[period].toLowerCase()} para la cuenta ${membership?.tenant.name ?? slug}.`)}
                  target="_blank"
                  rel="noopener"
                  className="mt-5 flex w-full items-center justify-center rounded-full bg-accent-400 px-6 py-3.5 text-sm font-bold text-brand-900 shadow-lg shadow-accent-500/30 hover:bg-accent-300"
                >
                  Escríbenos por WhatsApp para activarlo
                </a>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
