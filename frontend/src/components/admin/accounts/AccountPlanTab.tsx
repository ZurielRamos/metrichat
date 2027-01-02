import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowDownCircle, ArrowUpCircle, CalendarClock, Coins, Loader2, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { TrialCard } from "@/components/admin/TrialCard";
import { SubscriptionCard } from "@/components/admin/SubscriptionCard";
import { CreditsCard } from "@/components/admin/CreditsCard";
import { NumberField } from "@/components/ui/number-field";
import { KeyValueList, SectionCard, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { api } from "@/services/api";
import { accounts, commercialStatus, fmtCredits, type AccountOverview, type CreditMovement } from "@/services/accounts";
import { apiErrorText, fmtDate } from "@/services/people";
import { cn } from "@/lib/utils";
import { AccountCostsModal } from "./AccountCostsModal";
import { SwitchRow } from "./SwitchRow";

const TYPE_LABELS: Record<CreditMovement["type"], string> = {
  grant: "Entrega",
  purchase: "Compra",
  consume: "Consumo",
  refund: "Reembolso",
  expire: "Vencimiento",
  adjustment: "Ajuste",
};

/**
 * Plan y créditos. Quien administra cuentas ve y cambia la prueba, el plan, los créditos y los
 * consumos; el resto del equipo solo consulta el resumen y los movimientos.
 */
export function AccountPlanTab({ account, canManage, onChanged }: { account: AccountOverview; canManage: boolean; onChanged: () => void }) {
  const [version, setVersion] = useState(0);
  const [trialKey, setTrialKey] = useState(0);
  const [costsOpen, setCostsOpen] = useState(false);
  const changed = useCallback(() => {
    setVersion((v) => v + 1);
    onChanged();
  }, [onChanged]);
  const cs = commercialStatus(account);

  return (
    <div className="space-y-5">
      {canManage ? (
        <>
          <TrialCard key={`trial-${trialKey}`} tenantId={account.id} onChanged={changed} />
          <SubscriptionCard
            tenantId={account.id}
            onChanged={() => {
              setTrialKey((k) => k + 1);
              changed();
            }}
          />
          <CreditsCard tenantId={account.id} version={version} onChanged={changed} />
          {account.planStatus === "active" && <MonthlyCreditsCard tenantId={account.id} onSaved={changed} />}
          <SectionCard
            title="Consumos"
            description="Cuántos créditos descuenta cada uso (SMS, WhatsApp, llamadas, email, IA) en esta cuenta, y su modelo de IA."
            icon={Settings2}
            action={
              <button type="button" className={btnSecondary} onClick={() => setCostsOpen(true)}>
                Configurar
              </button>
            }
          />
        </>
      ) : (
        <SectionCard title="Plan" icon={CalendarClock}>
          <KeyValueList
            items={[
              { label: "Estado", value: cs.label },
              ...(cs.hint ? [{ label: "Vigencia", value: cs.hint }] : []),
              { label: "Créditos disponibles", value: fmtCredits(account.credits) },
              { label: "Cupo de usuarios", value: `${account.seatsUsed} de ${account.maxAgents}` },
            ]}
          />
        </SectionCard>
      )}
      <MovementsCard tenantId={account.id} version={version} />
      {costsOpen && <AccountCostsModal tenantId={account.id} onClose={() => setCostsOpen(false)} />}
    </div>
  );
}

/** Créditos mensuales del plan manual (cuentas creadas desde el panel, sin plan pagado). */
function MonthlyCreditsCard({ tenantId, onSaved }: { tenantId: string; onSaved: () => void }) {
  const [credits, setCredits] = useState<number | null>(0);
  const [rollover, setRollover] = useState(false);
  const [initial, setInitial] = useState<{ credits: number; rollover: boolean; exists: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get<{ plan: { monthlyCredits: number; rollover: boolean } | null }>(`/tenants/${tenantId}/billing`)
      .then(({ data }) => {
        const p = data.plan;
        setCredits(p?.monthlyCredits ?? 0);
        setRollover(!!p?.rollover);
        setInitial({ credits: p?.monthlyCredits ?? 0, rollover: !!p?.rollover, exists: !!p });
      })
      .catch(() => setInitial({ credits: 0, rollover: false, exists: false }));
  }, [tenantId]);

  const dirty = !!initial && ((credits ?? 0) !== initial.credits || rollover !== initial.rollover);

  const save = async () => {
    setSaving(true);
    const body = { type: "monthly", monthlyCredits: credits ?? 0, rollover };
    try {
      if (initial?.exists) await api.patch(`/tenants/${tenantId}/billing/plan`, body);
      else await api.post(`/tenants/${tenantId}/billing/plan`, body);
      setInitial({ credits: credits ?? 0, rollover, exists: true });
      toast.success("Créditos mensuales guardados");
      onSaved();
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudieron guardar los créditos mensuales"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard title="Créditos mensuales" description="Plan manual: créditos que recibe la cuenta al inicio de cada mes, aparte de un plan pagado." icon={Coins}>
      {!initial ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Créditos por mes</p>
            <NumberField aria-label="Créditos por mes" className={inputBase} decimals={0} min={0} value={credits} onChange={setCredits} />
          </div>
          <div className="sm:pt-6">
            <SwitchRow label="Acumular" hint="Los no usados pasan al mes siguiente" checked={rollover} onChange={setRollover} />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button type="button" className={btnPrimary} disabled={!dirty || saving} onClick={save}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </button>
          </div>
        </div>
      )}
    </SectionCard>
  );
}

function MovementsCard({ tenantId, version }: { tenantId: string; version: number }) {
  const [items, setItems] = useState<CreditMovement[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    (p: number) => {
      setLoading(true);
      accounts
        .transactions(tenantId, p)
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
  useEffect(() => load(1), [load, version]);

  return (
    <SectionCard title="Movimientos de créditos" description={total ? `${total.toLocaleString("es-CO")} movimientos` : undefined} icon={Activity}>
      {items.length === 0 && !loading ? (
        <p className="text-sm text-muted-foreground">Sin movimientos registrados.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((tx) => {
            const positive = tx.amount >= 0;
            const Icon = positive ? ArrowDownCircle : ArrowUpCircle;
            return (
              <li key={tx.id} className="flex items-center gap-3 py-2.5">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                    positive ? "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300" : "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{tx.description || tx.source || TYPE_LABELS[tx.type]}</p>
                  <p className="text-xs text-muted-foreground">
                    {TYPE_LABELS[tx.type] ?? tx.type} · {fmtDate(tx.createdAt, true)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cn("text-sm font-bold tabular-nums", positive ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300")}>
                    {positive ? "+" : ""}
                    {fmtCredits(tx.amount)}
                  </p>
                  <p className="text-[11px] tabular-nums text-muted-foreground">Saldo {fmtCredits(tx.balanceAfter)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {loading && <Loader2 className="mx-auto mt-3 h-4 w-4 animate-spin text-muted-foreground" />}
      {!loading && items.length < total && (
        <button type="button" className={cn(btnSecondary, "mt-3")} onClick={() => load(page + 1)}>
          Ver más
        </button>
      )}
    </SectionCard>
  );
}
