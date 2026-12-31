import { useEffect, useMemo, useState } from "react";
import { Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Pill, SectionCard, btnGhost } from "@/components/ui/module-ui";
import { apiError, finance, todayBogota, type PeriodClose } from "@/services/finance";
import { ReasonModal } from "./shared";

/** Últimos 12 meses terminados, del más reciente al más antiguo. */
function lastMonths(count = 12): string[] {
  const [y, m] = todayBogota().split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 2 - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

const monthLabel = (p: string) =>
  new Date(`${p}-01T12:00:00Z`).toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });

export function FinancePeriods({ canClose }: { canClose: boolean }) {
  const [closes, setCloses] = useState<PeriodClose[]>([]);
  const [closing, setClosing] = useState<string | null>(null);
  const [reopening, setReopening] = useState<string | null>(null);

  const load = () => finance.periods().then(setCloses).catch((err) => toast.error(apiError(err, "No se pudieron cargar los períodos")));
  useEffect(() => {
    load();
  }, []);

  const current = useMemo(() => {
    const map = new Map<string, PeriodClose>();
    for (const c of closes) if (!c.reopenedAt && !map.has(c.period)) map.set(c.period, c);
    return map;
  }, [closes]);

  const close = async () => {
    if (!closing) return;
    try {
      await finance.closePeriod(closing, "");
      toast.success(`${monthLabel(closing)} cerrado`);
      setClosing(null);
      load();
    } catch (err) {
      toast.error(apiError(err, "No se pudo cerrar el período"));
    }
  };

  const reopen = async (reason: string) => {
    if (!reopening) return;
    try {
      await finance.reopenPeriod(reopening, reason);
      toast.success(`${monthLabel(reopening)} reabierto`);
      setReopening(null);
      load();
    } catch (err) {
      toast.error(apiError(err, "No se pudo reabrir el período"));
    }
  };

  return (
    <SectionCard icon={Lock} title="Cierre de períodos" description="Un mes cerrado no acepta movimientos nuevos. Ciérralo cuando el contador termine la conciliación.">
      <ul className="divide-y divide-border">
        {lastMonths().map((p) => {
          const c = current.get(p);
          const history = closes.filter((x) => x.period === p && x.reopenedAt);
          return (
            <li key={p} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium capitalize text-foreground">{monthLabel(p)}</p>
                <p className="text-xs text-muted-foreground">
                  {c ? `Cerrado el ${new Date(c.closedAt).toLocaleDateString("es-CO")}` : "Abierto"}
                  {history.length > 0 && ` · reabierto ${history.length} vez/veces (último motivo: ${history[0].reopenReason})`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {c ? <Pill tone="success" icon={Lock}>Cerrado</Pill> : <Pill>Abierto</Pill>}
                {canClose &&
                  (c ? (
                    <button type="button" className={btnGhost} onClick={() => setReopening(p)}>
                      <LockOpen className="h-3.5 w-3.5" /> Reabrir
                    </button>
                  ) : (
                    <button type="button" className={btnGhost} onClick={() => setClosing(p)}>
                      <Lock className="h-3.5 w-3.5" /> Cerrar
                    </button>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
      {!canClose && <p className="mt-3 text-xs text-muted-foreground">Solo el owner de plataforma puede cerrar y reabrir períodos.</p>}

      <ConfirmModal
        open={!!closing}
        onClose={() => setClosing(null)}
        onConfirm={close}
        title={`Cerrar ${closing ? monthLabel(closing) : ""}`}
        description="No se podrán registrar ni confirmar movimientos con fecha de este mes. Los movimientos pendientes del mes deben confirmarse o cancelarse antes."
        confirmLabel="Cerrar período"
        variant="warning"
      />
      <ReasonModal
        open={!!reopening}
        title={`Reabrir ${reopening ? monthLabel(reopening) : ""}`}
        description="Reabrir un mes cerrado permite volver a registrar movimientos en él. El motivo queda en el historial."
        confirmLabel="Reabrir período"
        onClose={() => setReopening(null)}
        onConfirm={(reason) => reopen(reason)}
      />
    </SectionCard>
  );
}
