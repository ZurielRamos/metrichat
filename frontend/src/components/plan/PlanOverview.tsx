import { AlertTriangle, CalendarClock, CalendarDays, Check, Coins, CreditCard, Repeat, RefreshCw, UserPlus, Users } from "lucide-react";
import { PERIOD_LABELS, formatCop, formatUsd, type SubscriptionHistory, type SubscriptionState } from "@/services/subscriptions";
import type { BalanceDetail } from "@/services/credits";

const DAY = 86_400_000;
const extraLabel = (n: number) => `${n} adicional${n === 1 ? "" : "es"}`;
const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }) : "—";

function Stat({ icon: Icon, label, value, hint, warn }: { icon: typeof Users; label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className={`rounded-xl border bg-card p-4 ${warn ? "border-amber-500/40" : "border-border"}`}>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </p>
      <p className="mt-1 text-xl font-bold text-foreground">{value}</p>
      {hint && <p className={`mt-0.5 text-xs ${warn ? "text-amber-600" : "text-muted-foreground"}`}>{hint}</p>}
    </div>
  );
}

/** Resumen del plan vigente: detalles, fechas, uso de usuarios y créditos, y las acciones de renovar o cambiar. */
export function PlanOverview({
  state,
  history,
  balance,
  canBuy,
  onChangePlan,
  onAddUsers,
  onEnableAutoRenew,
  onCancelAutoRenew,
}: {
  state: SubscriptionState;
  history: SubscriptionHistory | null;
  balance: BalanceDetail | null;
  canBuy: boolean;
  onChangePlan: () => void;
  onAddUsers: () => void;
  onEnableAutoRenew: () => void;
  onCancelAutoRenew: () => void;
}) {
  const current = state.current!;
  const plan = current.plan;
  const now = Date.now();
  const endsAt = state.endsAt ?? current.endsAt;
  const daysLeft = endsAt ? Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / DAY)) : 0;
  const renewal = state.autoRenewal;
  const autoOn = renewal?.status === "authorized";
  const expiringSoon = daysLeft <= 7 && !autoOn;
  // Períodos ya pagados que empiezan cuando termine el actual.
  const queued = (history?.subscriptions ?? []).filter((s) => s.status === "active" && s.startsAt && new Date(s.startsAt).getTime() > now);
  const maxUsers = plan.maxUsers + current.extraUsers;
  const members = history?.members ?? null;
  const planCredits = balance?.byType.find((t) => t.key === "plan")?.amount ?? 0;
  const usedPct = plan.creditsPerMonth > 0 ? Math.min(100, Math.round(((plan.creditsPerMonth - planCredits) / plan.creditsPerMonth) * 100)) : 0;

  return (
    <div className="space-y-4">
      {/* Encabezado del plan */}
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2">
              <span className="text-xl font-bold text-foreground">Plan {plan.name}</span>
              <span className="rounded-full bg-green-500/15 px-2.5 py-0.5 text-xs font-semibold text-green-600">Activo</span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {PERIOD_LABELS[current.period]} · {formatUsd(current.priceUsd)} por {current.months === 1 ? "el mes" : `${current.months} meses`}
              {current.amountCop ? ` (${formatCop(current.amountCop)})` : ""} · {current.source === "mercadopago" ? "pagado con Mercado Pago" : "activado por Metri.chat"}
            </p>
          </div>
          {canBuy && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onAddUsers} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted">
                <UserPlus className="h-4 w-4" /> Agregar usuarios
              </button>
              <button type="button" onClick={onChangePlan} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">
                <RefreshCw className="h-4 w-4" /> Renovar o cambiar de plan
              </button>
            </div>
          )}
        </div>

        {expiringSoon && queued.length === 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Tu plan vence {daysLeft === 0 ? "hoy" : daysLeft === 1 ? "mañana" : `en ${daysLeft} días`}. Renuévalo para que tu cuenta no quede en solo lectura.
            </span>
          </p>
        )}
        {queued.length > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-green-500/30 bg-green-500/10 p-3 text-sm text-foreground">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
            <span>
              Renovación ya pagada: {queued.map((q) => `${q.plan.name} ${PERIOD_LABELS[q.period].toLowerCase()} del ${fmtDate(q.startsAt)} al ${fmtDate(q.endsAt)}`).join("; ")}.
            </span>
          </p>
        )}

        {/* Renovación automática */}
        <div className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${autoOn ? "border-brand-500/30 bg-brand-500/5" : "border-border bg-muted/40"}`}>
          <p className="flex items-start gap-2 text-sm text-foreground">
            <Repeat className={`mt-0.5 h-4 w-4 shrink-0 ${autoOn ? "text-brand-600" : "text-muted-foreground"}`} />
            {autoOn ? (
              <span>
                <strong>Renovación automática activa.</strong>{" "}
                {renewal?.nextChargeAt
                  ? `Próximo cobro el ${fmtDate(renewal.nextChargeAt)}: ${formatUsd(renewal.priceUsd)} (cerca de ${formatCop(renewal.amountCop)} con la TRM de hoy).`
                  : `Mercado Pago cobra ${formatUsd(renewal?.priceUsd ?? 0)} a tu tarjeta cada período.`}
              </span>
            ) : renewal?.status === "paused" ? (
              <span>
                <strong>Renovación automática en pausa.</strong> Mercado Pago no pudo cobrar a tu tarjeta. Revisa tu medio de pago en Mercado Pago o paga el período manualmente.
              </span>
            ) : renewal?.status === "pending" ? (
              <span>
                <strong>Renovación automática pendiente.</strong> Falta autorizar tu tarjeta en Mercado Pago.
              </span>
            ) : (
              <span>
                <strong>Renovación manual.</strong> Tu plan no se cobra solo: renuévalo antes del {fmtDate(endsAt)}.
              </span>
            )}
          </p>
          {canBuy &&
            (renewal && renewal.status !== "cancelled" ? (
              <button type="button" onClick={onCancelAutoRenew} className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                Cancelar renovación automática
              </button>
            ) : state.autoRenewEnabled ? (
              <button type="button" onClick={onEnableAutoRenew} className="shrink-0 rounded-lg border border-brand-600 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-100 dark:hover:bg-brand-700/30">
                Activar renovación automática
              </button>
            ) : null)}
        </div>

        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-sm text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <Check className="h-4 w-4 text-brand-600" /> {plan.creditsPerMonth.toLocaleString("es-CO")} créditos al mes
          </li>
          <li className="flex items-center gap-1.5">
            <Check className="h-4 w-4 text-brand-600" /> {plan.maxUsers} usuarios incluidos{current.extraUsers ? ` + ${extraLabel(current.extraUsers)}` : ""}
          </li>
          {plan.perks.map((perk) => (
            <li key={perk} className="flex items-center gap-1.5">
              <Check className="h-4 w-4 text-brand-600" /> {perk}
            </li>
          ))}
        </ul>
      </div>

      {/* Fechas y uso */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={CalendarDays} label="Inicio del período" value={fmtDate(current.startsAt)} />
        <Stat
          icon={CalendarClock}
          label="Vence"
          value={fmtDate(endsAt)}
          hint={daysLeft === 0 ? "Vence hoy" : `Faltan ${daysLeft} ${daysLeft === 1 ? "día" : "días"}`}
          warn={expiringSoon && queued.length === 0}
        />
        <Stat
          icon={Users}
          label="Usuarios"
          value={members === null ? `${maxUsers}` : `${members} de ${maxUsers}`}
          hint={members !== null && members >= maxUsers ? "Llegaste al límite: agrega usuarios para invitar más" : `${plan.maxUsers} incluidos${current.extraUsers ? ` + ${extraLabel(current.extraUsers)}` : ""}`}
          warn={members !== null && members >= maxUsers}
        />
        <Stat
          icon={Coins}
          label="Créditos del plan este mes"
          value={`${Math.round(planCredits).toLocaleString("es-CO")} de ${plan.creditsPerMonth.toLocaleString("es-CO")}`}
          hint={current.nextCreditsAt ? `Usaste ${usedPct}% · se renuevan el ${fmtDate(current.nextCreditsAt)}` : `Usaste ${usedPct}%`}
          warn={usedPct >= 90}
        />
      </div>
      {current.exchangeRate ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CreditCard className="h-3.5 w-3.5" /> Tasa usada en el pago: 1 USD = {formatCop(current.exchangeRate)}
        </p>
      ) : null}
    </div>
  );
}
