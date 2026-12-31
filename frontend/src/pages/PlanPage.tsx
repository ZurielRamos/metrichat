import { ConfirmModal } from "@/components/ConfirmModal";
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, CheckCircle2, Clock, Coins, Loader2, Sparkles, Users, XCircle } from "lucide-react";
import { PlanOverview } from "@/components/plan/PlanOverview";
import { PlanHistory } from "@/components/plan/PlanHistory";
import { buyCreditPackage, formatCredits, getCredits, verifyCreditPayment, type CreditsOverview } from "@/services/credits";
import { useAuth } from "@/context/AuthContext";
import { salesWhatsappUrl } from "@/services/signup";
import {
  BILLING_PERIODS,
  PERIOD_LABELS,
  formatUsd,
  getCatalog,
  getSubscription,
  getSubscriptionHistory,
  verifyRenewal,
  cancelAutoRenewal,
  verifyPayment,
  type BillingPeriod,
  type Catalog,
  type SubscriptionHistory,
  type SubscriptionState,
} from "@/services/subscriptions";

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }) : "";

type ReturnState = "checking" | "approved" | "pending" | "failed" | null;

/** Planes de la cuenta: resumen del plan vigente o selector de planes. El pago se hace en /plan/checkout. */
export function PlanPage() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const membership = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = membership?.tenantId ?? "";
  const canBuy = !!user?.isSuperAdmin || membership?.role === "owner" || membership?.role === "admin";

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [state, setState] = useState<SubscriptionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<BillingPeriod>("annual");
  const [returnState, setReturnState] = useState<ReturnState>(null);
  const [returnKind, setReturnKind] = useState<"plan" | "creditos">("plan");
  const [credits, setCredits] = useState<CreditsOverview | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [history, setHistory] = useState<SubscriptionHistory | null>(null);
  // Con plan vigente se muestra el resumen; "choosing" abre el selector para renovar o cambiar.
  const [choosing, setChoosing] = useState(false);
  const [cancellingRenewal, setCancellingRenewal] = useState(false);
  const [confirmCancelRenewal, setConfirmCancelRenewal] = useState(false);

  useEffect(() => {
    if (!tenantId) return;
    Promise.all([getCatalog(tenantId), getSubscription(tenantId), getCredits(tenantId).catch(() => null), getSubscriptionHistory(tenantId).catch(() => null)])
      .then(([c, s, cr, h]) => {
        setCatalog(c);
        setState(s);
        setCredits(cr);
        setHistory(h);
        if (s.current) setPeriod(s.current.period);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [tenantId]);

  // Vuelta desde Mercado Pago: se confirma el pago sin esperar la notificación.
  useEffect(() => {
    const kind = params.get("pago");
    if (!tenantId || (kind !== "resultado" && kind !== "creditos" && kind !== "renovacion")) return;
    setReturnKind(kind === "creditos" ? "creditos" : "plan");
    // Vuelta desde autorizar la renovación automática.
    if (kind === "renovacion") {
      const preapprovalId = params.get("preapproval_id");
      const clearR = () => setParams({}, { replace: true });
      if (!preapprovalId) {
        setReturnState("pending");
        clearR();
        return;
      }
      setReturnState("checking");
      verifyRenewal(tenantId, preapprovalId)
        .then(async (s) => {
          setState(s);
          const ok = s.current?.status === "active";
          setReturnState(ok && s.result.charged >= 0 && s.autoRenewal?.status === "authorized" ? "approved" : s.result.status === "cancelled" ? "failed" : "pending");
          if (ok) {
            setChoosing(false);
            await refreshUser();
            getSubscriptionHistory(tenantId).then(setHistory).catch(() => undefined);
            getCredits(tenantId).then(setCredits).catch(() => undefined);
          }
        })
        .catch(() => setReturnState("pending"))
        .finally(clearR);
      return;
    }
    const paymentId = params.get("payment_id") || params.get("collection_id");
    const mpStatus = params.get("status") || params.get("collection_status");
    const clear = () => setParams({}, { replace: true });
    if (!paymentId || paymentId === "null") {
      setReturnState(mpStatus === "failure" || mpStatus === "rejected" ? "failed" : "pending");
      clear();
      return;
    }
    setReturnState("checking");
    if (kind === "creditos") {
      verifyCreditPayment(tenantId, paymentId)
        .then((r) => {
          setCredits(r);
          getSubscriptionHistory(tenantId).then(setHistory).catch(() => undefined);
          setReturnState(r.result.status === "paid" ? "approved" : r.result.status === "failed" || mpStatus === "rejected" ? "failed" : "pending");
        })
        .catch(() => setReturnState("pending"))
        .finally(clear);
      return;
    }
    verifyPayment(tenantId, paymentId)
      .then(async (s) => {
        setState(s);
        const ok = s.current?.status === "active" && s.current.source === "mercadopago";
        setReturnState(ok ? "approved" : mpStatus === "rejected" || s.lastPending?.status === "failed" ? "failed" : "pending");
        if (ok) {
          setChoosing(false);
          await refreshUser();
          getSubscriptionHistory(tenantId).then(setHistory).catch(() => undefined);
          getCredits(tenantId).then(setCredits).catch(() => undefined);
        }
      })
      .catch(() => setReturnState("pending"))
      .finally(clear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  async function buyPackage(packageId: string) {
    setBuying(packageId);
    try {
      const { checkoutUrl } = await buyCreditPackage(tenantId, packageId);
      window.location.assign(checkoutUrl);
    } catch {
      setBuying(null); // el interceptor ya mostró el motivo
    }
  }

  async function stopRenewal() {
    setCancellingRenewal(true);
    try {
      setState(await cancelAutoRenewal(tenantId));
      setConfirmCancelRenewal(false);
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setCancellingRenewal(false);
    }
  }

  /** Lleva al checkout con el plan, el período y los usuarios elegidos. */
  function goCheckout(planKey: string, opts: { period?: BillingPeriod; users?: number; auto?: boolean } = {}) {
    const q = new URLSearchParams({ plan: planKey, period: opts.period ?? period, users: String(opts.users ?? 0) });
    if (opts.auto) q.set("auto", "1");
    navigate(`/${slug}/plan/checkout?${q.toString()}`);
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
  const showOverview = !!current && !choosing;
  const openChooser = () => {
    if (current) setPeriod(current.period);
    setChoosing(true);
    window.scrollTo({ top: 0 });
  };
  // Con plan vigente, agregar usuarios o activar la renovación va directo al checkout del mismo plan.
  const checkoutCurrent = (auto: boolean) => {
    if (current) goCheckout(current.plan.key, { period: current.period, users: current.extraUsers, auto });
  };

  return (
    <div className="h-full overflow-auto pb-10">
      <div className="mx-auto max-w-6xl px-1">
        {showOverview ? (
          <div className="pt-4">
            <h1 className="text-2xl font-bold text-foreground">Tu plan</h1>
            <p className="mt-1 text-sm text-muted-foreground">Detalles, fechas, créditos e historial de pagos de {membership?.tenant.name ?? "tu cuenta"}.</p>
          </div>
        ) : (
          <div className="relative pt-4 text-center">
            {current && (
              <button
                type="button"
                onClick={() => setChoosing(false)}
                className="absolute left-0 top-4 inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" /> Volver a mi plan
              </button>
            )}
            <span className="inline-block rounded-full bg-accent-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-accent-700 dark:bg-accent-500/15 dark:text-accent-300">Planes</span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-foreground">{current ? "Renueva o cambia tu plan" : "Elige tu plan. Un solo sistema de créditos para todo."}</h1>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">Precio por cuenta en dólares, con usuarios incluidos. Pagas en pesos colombianos con la tasa del día: tarjeta, PSE, Nequi o efectivo.</p>
          </div>
        )}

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
              {returnState === "approved" && returnKind === "plan" && (
                <>
                  <strong>¡Pago recibido!</strong> Tu plan {current?.plan.name} está activo hasta el {fmtDate(state?.endsAt)}.
                </>
              )}
              {returnState === "approved" && returnKind === "creditos" && (
                <>
                  <strong>¡Pago recibido!</strong> Tus créditos ya están en tu cuenta.
                </>
              )}
              {returnState === "pending" && (
                <>
                  <strong>Tu pago está en proceso.</strong> Si pagaste en efectivo o por PSE puede tardar unos minutos.{" "}
                  {returnKind === "plan" ? "Activaremos tu plan" : "Recibirás tus créditos"} apenas Mercado Pago lo confirme.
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

        {showOverview && state && (
          <div className="mt-5">
            <PlanOverview
              state={state}
              history={history}
              balance={credits?.balance ?? null}
              canBuy={canBuy}
              onChangePlan={openChooser}
              onAddUsers={() => checkoutCurrent(false)}
              onEnableAutoRenew={() => checkoutCurrent(true)}
              onCancelAutoRenew={() => setConfirmCancelRenewal(true)}
            />
            <ConfirmModal
              open={confirmCancelRenewal}
              onClose={() => setConfirmCancelRenewal(false)}
              onConfirm={stopRenewal}
              title="Cancelar la renovación automática"
              description={`Mercado Pago dejará de cobrar a tu tarjeta. Tu plan sigue activo hasta el ${fmtDate(state.endsAt)}; después tendrás que renovarlo manualmente.`}
              confirmLabel="Cancelar renovación"
              cancelLabel="Mantenerla"
              variant="warning"
              loading={cancellingRenewal}
            />
          </div>
        )}

        {!showOverview && (
        <>
        {current && returnState !== "approved" && (
          <p className="mx-auto mt-5 max-w-2xl rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">
            Tu plan actual es <strong className="text-foreground">{current.plan.name}</strong> ({PERIOD_LABELS[current.period].toLowerCase()}), activo hasta el{" "}
            {fmtDate(state?.endsAt)}. Si pagas el mismo plan, el tiempo se suma al final.
          </p>
        )}

        {/* Período */}
        <div className="mt-8 flex justify-center">
          <div className="inline-flex flex-wrap justify-center gap-1 rounded-full bg-card p-1.5 shadow-sm border border-border" role="radiogroup" aria-label="Período de pago">
            {BILLING_PERIODS.map((p) => {
              const d = catalog?.discounts[p] ?? 0;
              const on = period === p;
              return (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setPeriod(p)}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition ${
                    on ? "bg-accent-400 text-brand-900 shadow-md shadow-accent-500/30" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {PERIOD_LABELS[p]}
                  {d > 0 && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">-{d}%</span>}
                </button>
              );
            })}
          </div>
        </div>
        {period !== "annual" && annualDiscount > 0 && <p className="mt-3 text-center text-xs text-muted-foreground">Con el pago anual ahorras {annualDiscount}%.</p>}

        {/* Planes */}
        <div className="mt-10 grid items-stretch gap-5 md:grid-cols-3">
          {catalog?.plans.map((p) => {
            const q = p.prices[period];
            const isCurrent = current?.planId === p.id;
            const pop = p.isPopular;
            const muted = pop ? "text-brand-200" : "text-muted-foreground";
            const badgeBox = `mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${pop ? "bg-accent-400 text-brand-900" : "bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"}`;
            const check = `mt-0.5 h-4 w-4 shrink-0 ${pop ? "text-accent-400" : "text-accent-600"}`;
            return (
              <div
                key={p.id}
                className={`relative flex flex-col rounded-3xl p-7 transition duration-300 hover:-translate-y-1 ${
                  pop
                    ? "bg-gradient-to-b from-brand-800 to-brand-900 text-white shadow-2xl shadow-brand-800/40 ring-2 ring-accent-400"
                    : "bg-card text-foreground border border-border hover:shadow-xl"
                }`}
              >
                {pop && (
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent-400 px-4 py-1 text-xs font-extrabold text-brand-900 shadow-lg shadow-accent-500/40">
                    ★ Más popular
                  </span>
                )}
                {isCurrent && (
                  <span className={`absolute right-5 top-5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${pop ? "bg-white/15 text-white" : "bg-green-500/15 text-green-600"}`}>Tu plan</span>
                )}
                <h2 className="text-2xl font-extrabold">{p.name}</h2>
                <p className={`mt-2 min-h-[3rem] text-sm ${muted}`}>{p.description}</p>
                <p className="mt-6 flex items-baseline gap-1.5">
                  <span className="text-4xl font-extrabold tracking-tight xl:text-5xl">{formatUsd(q.perMonthUsd)}</span>
                </p>
                <p className={`text-sm ${muted}`}>Por cuenta/mes</p>
                <p className={`mt-3 min-h-[2.5rem] text-xs ${pop ? "text-brand-300" : "text-muted-foreground"}`}>
                  {q.months > 1 ? (
                    <>
                      Pagas <strong className={pop ? "text-white" : "text-foreground"}>{formatUsd(q.totalUsd)}</strong> cada {q.months} meses · ahorras {formatUsd(q.savingsUsd)}
                    </>
                  ) : (
                    "Pago mes a mes"
                  )}
                </p>
                <hr className={`my-6 ${pop ? "border-white/15" : "border-border"}`} />
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <span className={badgeBox}>
                      <Users className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xl font-extrabold leading-tight">{p.maxUsers} usuarios</p>
                      <p className={`text-xs ${muted}`}>Usuario adicional: {formatUsd(p.extraUserPriceUsd)}/mes</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className={badgeBox}>
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xl font-extrabold leading-tight">{p.creditsPerMonth.toLocaleString("es-CO")}</p>
                      <p className={`text-xs ${muted}`}>créditos/mes para toda la cuenta</p>
                    </div>
                  </div>
                </div>
                <ul className="mt-5 flex-1 space-y-2 text-xs">
                  {["Un solo saldo de créditos para todas las funciones", ...p.perks].map((perk) => (
                    <li key={perk} className={`flex gap-2 ${muted}`}>
                      <Check className={check} /> {perk}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => goCheckout(p.key, { users: isCurrent ? current?.extraUsers : 0 })}
                  className={`mt-8 w-full rounded-full px-6 py-3 text-sm font-bold transition duration-300 hover:-translate-y-0.5 ${
                    pop
                      ? "bg-accent-400 text-brand-900 shadow-lg shadow-accent-500/30 hover:bg-accent-300"
                      : "border border-brand-700 text-brand-800 hover:bg-brand-50 dark:border-brand-400 dark:text-brand-100 dark:hover:bg-brand-700/30"
                  }`}
                >
                  {isCurrent ? "Renovar este plan" : `Elegir ${p.name}`}
                </button>
              </div>
            );
          })}
        </div>

        </>
        )}

        {/* Créditos: solo con un plan vigente */}
        {showOverview && credits && (
          <section className="mt-10" aria-labelledby="creditos-titulo">
            <h2 id="creditos-titulo" className="flex items-center gap-2 text-lg font-bold text-foreground">
              <Coins className="h-5 w-5 text-brand-600" /> Créditos de tu cuenta
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tienes {formatCredits(credits.balance.available)} créditos. Se gastan en este orden:
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {credits.balance.byType.map((t, i) => (
                <div key={t.key} className="rounded-xl border border-border bg-card p-3">
                  <p className="text-xs text-muted-foreground">
                    {i + 1}. {t.name}
                  </p>
                  <p className="mt-1 text-lg font-bold text-foreground">{formatCredits(t.amount)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {t.renewsMonthly ? "Se renuevan cada mes" : t.expiresWithPlan ? "Vencen al terminar la prueba o el plan" : "Se mantienen de un mes a otro"}
                    {t.nextExpiry ? ` · vencen el ${fmtDate(t.nextExpiry)}` : ""}
                  </p>
                </div>
              ))}
              {credits.balance.byType.length === 0 && <p className="text-sm text-muted-foreground">Aún no tienes créditos.</p>}
            </div>

            {credits.packages.length > 0 && (
              <>
                <h3 className="mt-8 text-base font-semibold text-foreground">Recarga créditos adicionales</h3>
                <p className="mt-1 text-sm text-muted-foreground">No vencen al final del mes: se mantienen mientras tu cuenta esté activa.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {credits.packages.map((p) => (
                    <div key={p.id} className="flex flex-col rounded-xl border border-border bg-card p-4">
                      <p className="text-sm font-semibold text-foreground">{p.name}</p>
                      <p className="mt-1 text-2xl font-extrabold text-foreground">{formatUsd(p.priceUsd)}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.name.includes(formatCredits(p.credits)) ? "" : `${formatCredits(p.credits)} créditos · `}
                        {formatUsd(Math.round((p.priceUsd / p.credits) * 100000) / 100)} por cada 1.000
                      </p>
                      {!canBuy ? null : credits.paymentsEnabled ? (
                        <button
                          type="button"
                          onClick={() => buyPackage(p.id)}
                          disabled={!!buying}
                          className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-[#009ee3] px-3 py-2 text-sm font-semibold text-white hover:bg-[#008ccb] disabled:opacity-60"
                        >
                          {buying === p.id && <Loader2 className="h-4 w-4 animate-spin" />} Comprar
                        </button>
                      ) : (
                        <a
                          href={salesWhatsappUrl(`Hola, quiero recargar ${p.name} para la cuenta ${membership?.tenant.name ?? slug}.`)}
                          target="_blank"
                          rel="noopener"
                          className="mt-4 rounded-lg border border-brand-600 px-3 py-2 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-100 dark:hover:bg-brand-700/30"
                        >
                          Pedir por WhatsApp
                        </a>
                      )}
                    </div>
                  ))}
                </div>
                {!canBuy && <p className="mt-2 text-xs text-muted-foreground">Solo el propietario o un administrador puede comprar créditos.</p>}
              </>
            )}
          </section>
        )}

        {showOverview && (
          <div className="mx-auto mt-10 max-w-6xl">
            <PlanHistory tenantId={tenantId} history={history} />
          </div>
        )}
      </div>
    </div>
  );
}
