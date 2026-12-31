import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Clock, Coins, Hourglass, Loader2, PackagePlus, Receipt, RotateCcw, XCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { salesWhatsappUrl } from "@/services/signup";
import { formatUsd } from "@/services/subscriptions";
import {
  buyCreditPackage,
  formatCredits,
  getCreditUsage,
  getCredits,
  listCreditMovements,
  verifyCreditPayment,
  type CreditMovementRow,
  type CreditUsage,
  type CreditsOverview,
  type MovementKind,
} from "@/services/credits";

type RangeKey = "month" | "last_month" | "7d" | "30d" | "90d";
const RANGES: { key: RangeKey; label: string }[] = [
  { key: "month", label: "Este mes" },
  { key: "last_month", label: "Mes pasado" },
  { key: "7d", label: "7 días" },
  { key: "30d", label: "30 días" },
  { key: "90d", label: "90 días" },
];
const KINDS: { key: MovementKind; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "consumo", label: "Consumos" },
  { key: "entrada", label: "Entradas" },
  { key: "vencimiento", label: "Vencimientos" },
];
const TYPE_LABELS: Record<CreditMovementRow["type"], string> = {
  consume: "Consumo",
  refund: "Devolución",
  grant: "Entrega",
  purchase: "Compra",
  expire: "Vencimiento",
  adjustment: "Ajuste",
};
const BAR_COLORS = ["bg-brand-600", "bg-accent-500", "bg-emerald-500", "bg-sky-500", "bg-amber-500", "bg-rose-500", "bg-violet-500"];

const DAY_MS = 86_400_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Rango [from, to) en hora local. Los rangos que llegan a hoy terminan al final del día. */
function rangeFor(key: RangeKey, now = new Date()): { from: Date; to: Date } {
  const tomorrow = new Date(startOfDay(now).getTime() + DAY_MS);
  switch (key) {
    case "month":
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: tomorrow };
    case "last_month":
      return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 1) };
    case "7d":
      return { from: new Date(tomorrow.getTime() - 7 * DAY_MS), to: tomorrow };
    case "30d":
      return { from: new Date(tomorrow.getTime() - 30 * DAY_MS), to: tomorrow };
    case "90d":
      return { from: new Date(tomorrow.getTime() - 90 * DAY_MS), to: tomorrow };
  }
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }) : "");
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Todos los días del rango (hasta hoy), con 0 donde no hubo consumo. */
function fillDays(usage: CreditUsage | null, range: { from: Date; to: Date }) {
  if (!usage) return [];
  const map = new Map(usage.byDay.map((d) => [d.day, d.credits]));
  const end = Math.min(range.to.getTime(), startOfDay(new Date()).getTime() + DAY_MS);
  const out: { day: string; credits: number }[] = [];
  for (let t = startOfDay(range.from).getTime(); t < end; t += DAY_MS) {
    const key = ymd(new Date(t));
    out.push({ day: key, credits: map.get(key) ?? 0 });
  }
  return out;
}

type ReturnState = "checking" | "approved" | "pending" | "failed" | null;

/** Créditos de la cuenta: saldo por concepto, consumo por origen y por día, movimientos y recargas. */
export function Credits() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const membership = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = membership?.tenantId ?? "";
  const canBuy = !!user?.isSuperAdmin || membership?.role === "owner" || membership?.role === "admin";

  const [overview, setOverview] = useState<CreditsOverview | null>(null);
  const [rangeKey, setRangeKey] = useState<RangeKey>("month");
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);
  const [usage, setUsage] = useState<CreditUsage | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(true);
  const [kind, setKind] = useState<MovementKind>("all");
  const [source, setSource] = useState<string>("");
  const [moves, setMoves] = useState<CreditMovementRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingMoves, setLoadingMoves] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const [returnState, setReturnState] = useState<ReturnState>(null);

  const loadOverview = useCallback(() => {
    if (!tenantId) return;
    getCredits(tenantId).then(setOverview).catch(() => undefined);
  }, [tenantId]);

  useEffect(loadOverview, [loadOverview]);

  useEffect(() => {
    if (!tenantId) return;
    setLoadingUsage(true);
    getCreditUsage(tenantId, range.from, range.to)
      .then(setUsage)
      .catch(() => setUsage(null))
      .finally(() => setLoadingUsage(false));
  }, [tenantId, range]);

  const loadMoves = useCallback(
    async (offset: number) => {
      if (!tenantId) return;
      setLoadingMoves(true);
      try {
        const r = await listCreditMovements(tenantId, { kind, source: source || null, from: range.from, to: range.to, offset });
        setMoves((m) => (offset === 0 ? r.data : [...m, ...r.data]));
        setTotal(r.total);
      } catch {
        /* el interceptor ya avisó */
      } finally {
        setLoadingMoves(false);
      }
    },
    [tenantId, kind, source, range],
  );

  useEffect(() => {
    void loadMoves(0);
  }, [loadMoves]);

  // Vuelta desde Mercado Pago tras comprar un paquete.
  useEffect(() => {
    if (!tenantId || params.get("pago") !== "creditos") return;
    const paymentId = params.get("payment_id") || params.get("collection_id");
    const mpStatus = params.get("status") || params.get("collection_status");
    const clear = () => setParams({}, { replace: true });
    if (!paymentId || paymentId === "null") {
      setReturnState(mpStatus === "failure" || mpStatus === "rejected" ? "failed" : "pending");
      clear();
      return;
    }
    setReturnState("checking");
    verifyCreditPayment(tenantId, paymentId)
      .then((r) => {
        setOverview(r);
        setReturnState(r.result.status === "paid" ? "approved" : r.result.status === "failed" || mpStatus === "rejected" ? "failed" : "pending");
        if (r.result.status === "paid") void loadMoves(0);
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

  const days = useMemo(() => fillDays(usage, range), [usage, range]);
  const activeDays = Math.max(1, days.length);
  const balance = overview?.balance;
  const packages = overview?.packages ?? [];
  const sourceOptions = [{ value: "", label: "Todos los orígenes" }, ...(usage?.bySource ?? []).map((s) => ({ value: s.source, label: s.label }))];
  if (source && !sourceOptions.some((o) => o.value === source)) sourceOptions.push({ value: source, label: moves[0]?.sourceLabel ?? source });

  const pickSource = (s: string) => {
    setSource(s);
    setKind("all");
    document.getElementById("movimientos")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (!overview && !usage && loadingUsage) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto pb-12">
      <div className="mx-auto max-w-6xl px-1 pt-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Créditos</h1>
            <p className="mt-1 text-sm text-muted-foreground">En qué se gastan los créditos de {membership?.tenant.name ?? "tu cuenta"} y cómo recargar más.</p>
          </div>
          {packages.length > 0 && (
            <a
              href="#recargar"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("recargar")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="inline-flex items-center gap-2 rounded-full bg-accent-400 px-5 py-2.5 text-sm font-bold text-brand-900 shadow-lg shadow-accent-500/30 transition hover:-translate-y-0.5 hover:bg-accent-300"
            >
              <PackagePlus className="h-4 w-4" /> Recargar créditos
            </a>
          )}
        </div>

        {returnState && (
          <div
            role="status"
            className={`mt-5 flex items-start gap-3 rounded-xl border p-4 text-sm ${
              returnState === "approved" ? "border-green-500/30 bg-green-500/10" : returnState === "failed" ? "border-red-500/30 bg-red-500/10" : "border-amber-500/30 bg-amber-500/10"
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
                  <strong>¡Pago recibido!</strong> Tus créditos ya están en tu cuenta.
                </>
              )}
              {returnState === "pending" && (
                <>
                  <strong>Tu pago está en proceso.</strong> Si pagaste en efectivo o por PSE puede tardar unos minutos. Recibirás tus créditos apenas Mercado Pago lo confirme.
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

        {/* Saldo */}
        <div className="mt-6 grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Coins className="h-3.5 w-3.5" />
              </span>
              Créditos disponibles
            </p>
            <p className="mt-3 text-5xl font-extrabold tracking-tight text-foreground">{balance ? formatCredits(balance.available) : "—"}</p>
            {balance && balance.reserved > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">+ {formatCredits(balance.reserved)} reservados para campañas en curso</p>
            )}
            <p className="mt-4 text-xs text-muted-foreground">
              Consumidos en el período: <strong className="text-foreground">{usage ? formatCredits(usage.consumed) : "—"}</strong>
            </p>
          </div>
          <div className="rounded-3xl border border-border bg-card p-5">
            <p className="text-sm font-semibold text-foreground">Saldo por concepto</p>
            <p className="text-xs text-muted-foreground">Se gastan en este orden.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {(balance?.byType ?? []).map((t, i) => (
                <div key={t.key} className="rounded-xl bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">
                    {i + 1}. {t.name}
                  </p>
                  <p className="mt-1 text-xl font-bold text-foreground">{formatCredits(t.amount)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {t.renewsMonthly ? "Se renuevan cada mes" : t.expiresWithPlan ? "Vencen al terminar la prueba o el plan" : "Se mantienen de un mes a otro"}
                    {t.nextExpiry ? ` · vencen el ${fmtDate(t.nextExpiry)}` : ""}
                  </p>
                </div>
              ))}
              {balance && balance.byType.length === 0 && <p className="text-sm text-muted-foreground">No tienes créditos disponibles.</p>}
            </div>
          </div>
        </div>

        {/* Consumo */}
        <section className="mt-8 rounded-3xl border border-border bg-card p-5" aria-labelledby="consumo-titulo">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="consumo-titulo" className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Receipt className="h-4 w-4 text-muted-foreground" /> Consumo
            </h2>
            <div className="inline-flex flex-wrap rounded-full border border-border p-1" role="radiogroup" aria-label="Período">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  role="radio"
                  aria-checked={rangeKey === r.key}
                  onClick={() => setRangeKey(r.key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${rangeKey === r.key ? "bg-brand-600 text-white" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Créditos consumidos", value: usage ? formatCredits(usage.consumed) : "—", icon: ArrowDownRight, cls: "text-rose-500" },
              { label: "Promedio por día", value: usage ? formatCredits(usage.consumed / activeDays) : "—", icon: Hourglass, cls: "text-brand-500" },
              { label: "Créditos que entraron", value: usage ? formatCredits(usage.received) : "—", icon: ArrowUpRight, cls: "text-emerald-500" },
              { label: "Créditos vencidos", value: usage ? formatCredits(usage.expired) : "—", icon: RotateCcw, cls: "text-amber-500" },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl bg-muted/50 p-4">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <k.icon className={`h-3.5 w-3.5 ${k.cls}`} /> {k.label}
                </p>
                <p className="mt-1 text-2xl font-extrabold text-foreground">{k.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Por día</p>
              {loadingUsage ? (
                <div className="flex h-[220px] items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
                </div>
              ) : usage && usage.consumed > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={days} margin={{ top: 5, right: 5, left: -15, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="day" tickFormatter={fmtDay} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted))" }}
                      content={({ active, payload }) =>
                        active && payload?.length ? (
                          <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
                            <p className="text-muted-foreground">{fmtDay(String(payload[0].payload.day))}</p>
                            <p className="font-semibold text-foreground">{formatCredits(Number(payload[0].value))} créditos</p>
                          </div>
                        ) : null
                      }
                    />
                    <Bar dataKey="credits" fill="#6469c8" radius={[4, 4, 0, 0]} name="Créditos" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-[220px] items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
                  No hubo consumo en este período.
                </div>
              )}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Por origen</p>
              {usage && usage.bySource.length > 0 ? (
                <ul className="space-y-3">
                  {usage.bySource.map((s, i) => {
                    const pct = usage.consumed > 0 ? Math.max(0, (s.credits / usage.consumed) * 100) : 0;
                    return (
                      <li key={s.source}>
                        <button type="button" onClick={() => pickSource(s.source)} className="group w-full text-left" title="Ver sus movimientos">
                          <span className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="truncate text-foreground group-hover:underline">{s.label}</span>
                            <span className="shrink-0 font-semibold text-foreground">{formatCredits(s.credits)}</span>
                          </span>
                          <span className="mt-1 block h-2 overflow-hidden rounded-full bg-muted">
                            <span className={`block h-full rounded-full ${BAR_COLORS[i % BAR_COLORS.length]}`} style={{ width: `${pct}%` }} />
                          </span>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">
                            {Math.round(pct)}% · {s.count.toLocaleString("es-CO")} {s.count === 1 ? "operación" : "operaciones"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{loadingUsage ? "Cargando..." : "Sin consumos en este período."}</p>
              )}
            </div>
          </div>
        </section>

        {/* Recargar */}
        <section id="recargar" className="mt-8 scroll-mt-4" aria-labelledby="recargar-titulo">
          <h2 id="recargar-titulo" className="flex items-center gap-2 text-lg font-bold text-foreground">
            <PackagePlus className="h-5 w-5 text-accent-500" /> Recarga créditos adicionales
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">No vencen al final del mes: se mantienen mientras tu cuenta esté activa. Pagas en pesos con Mercado Pago.</p>
          {packages.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Por ahora no hay paquetes disponibles.{" "}
              <a href={salesWhatsappUrl(`Hola, quiero recargar créditos para la cuenta ${membership?.tenant.name ?? slug}.`)} target="_blank" rel="noopener" className="font-semibold text-brand-700 hover:underline dark:text-brand-200">
                Escríbenos por WhatsApp
              </a>
              .
            </p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {packages.map((p, i) => {
                const best = packages.length > 1 && i === packages.reduce((bi, x, xi, arr) => (x.priceUsd / x.credits < arr[bi].priceUsd / arr[bi].credits ? xi : bi), 0);
                return (
                  <div
                    key={p.id}
                    className={`relative flex flex-col rounded-3xl border p-6 transition hover:-translate-y-0.5 hover:shadow-xl ${best ? "border-accent-400 bg-accent-50/60 dark:bg-accent-500/10" : "border-border bg-card"}`}
                  >
                    {best && (
                      <span className="absolute -top-3 left-6 rounded-full bg-accent-400 px-3 py-0.5 text-[11px] font-extrabold text-brand-900">Mejor precio por crédito</span>
                    )}
                    {!p.name.includes(formatCredits(p.credits)) && <p className="text-sm font-semibold text-muted-foreground">{p.name}</p>}
                    <p className="mt-2 text-3xl font-extrabold text-foreground">
                      {formatCredits(p.credits)} <span className="text-base font-semibold text-muted-foreground">créditos</span>
                    </p>
                    <p className="mt-1 text-xl font-bold text-foreground">{formatUsd(p.priceUsd)}</p>
                    <p className="text-xs text-muted-foreground">{formatUsd(Math.round((p.priceUsd / p.credits) * 100000) / 100)} por cada 1.000 créditos</p>
                    <div className="mt-5 flex-1" />
                    {!canBuy ? null : overview?.paymentsEnabled ? (
                      <button
                        type="button"
                        onClick={() => buyPackage(p.id)}
                        disabled={!!buying}
                        className="flex items-center justify-center gap-2 rounded-full bg-[#009ee3] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#009ee3]/25 hover:bg-[#008ccb] disabled:opacity-60"
                      >
                        {buying === p.id && <Loader2 className="h-4 w-4 animate-spin" />} Comprar con Mercado Pago
                      </button>
                    ) : (
                      <a
                        href={salesWhatsappUrl(`Hola, quiero recargar ${p.name} para la cuenta ${membership?.tenant.name ?? slug}.`)}
                        target="_blank"
                        rel="noopener"
                        className="rounded-full border border-brand-600 px-4 py-2.5 text-center text-sm font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-100 dark:hover:bg-brand-700/30"
                      >
                        Pedir por WhatsApp
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {!canBuy && packages.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Solo el propietario o un administrador puede comprar créditos.</p>}
          <p className="mt-4 text-xs text-muted-foreground">
            ¿Necesitas más créditos cada mes?{" "}
            <Link to={`/${slug}/plan`} className="font-semibold text-brand-700 hover:underline dark:text-brand-200">
              Revisa los planes
            </Link>
            .
          </p>
        </section>
        {/* Movimientos */}
        <section id="movimientos" className="mt-8 scroll-mt-4 rounded-3xl border border-border bg-card p-5" aria-labelledby="movimientos-titulo">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="movimientos-titulo" className="text-base font-semibold text-foreground">
              Movimientos <span className="text-sm font-normal text-muted-foreground">· {RANGES.find((r) => r.key === rangeKey)?.label.toLowerCase()}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border p-0.5" role="tablist" aria-label="Tipo de movimiento">
                {KINDS.map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    role="tab"
                    aria-selected={kind === k.key}
                    onClick={() => setKind(k.key)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium ${kind === k.key ? "bg-brand-600 text-white" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <DropdownSelect value={source} onChange={setSource} options={sourceOptions} className="w-56" />
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            {loadingMoves && moves.length === 0 ? (
              <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin text-brand-500" />
            ) : moves.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No hay movimientos con estos filtros.</p>
            ) : (
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Fecha</th>
                    <th className="py-2 pr-3 font-medium">Concepto</th>
                    <th className="py-2 pr-3 font-medium">Tipo</th>
                    <th className="py-2 pr-3 text-right font-medium">Créditos</th>
                    <th className="py-2 text-right font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((m) => (
                    <tr key={m.id} className="border-b border-border align-top last:border-0">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{fmtDateTime(m.createdAt)}</td>
                      <td className="py-2.5 pr-3">
                        <p className="text-foreground">{m.sourceLabel}</p>
                        {m.description && m.description !== m.sourceLabel && <p className="text-xs text-muted-foreground">{m.description}</p>}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{TYPE_LABELS[m.type] ?? m.type}</td>
                      <td className={`whitespace-nowrap py-2.5 pr-3 text-right font-semibold ${m.amount > 0 ? "text-green-600" : "text-foreground"}`}>
                        {m.amount > 0 ? "+" : "−"}
                        {formatCredits(Math.abs(m.amount))}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right text-muted-foreground">{formatCredits(m.balanceAfter)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {moves.length < total && (
            <button
              type="button"
              onClick={() => loadMoves(moves.length)}
              disabled={loadingMoves}
              className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              {loadingMoves ? "Cargando..." : `Ver más movimientos (${total - moves.length})`}
            </button>
          )}
        </section>

      </div>
    </div>
  );
}
