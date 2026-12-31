import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ConfirmModal";
import { Pill, SectionCard, btnPrimary } from "@/components/ui/module-ui";
import { apiError, finance, formatMoney, type ReconcileResult, type ReconcileStatus } from "@/services/finance";

const ROLE_LABEL = { domestic: "Colombia (COP)", international: "Resto del mundo" } as const;

/** Pasarelas de pago y conciliación de sus pagos con el libro. */
export function FinanceGateways({ canWrite }: { canWrite: boolean }) {
  const [status, setStatus] = useState<ReconcileStatus | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ReconcileResult | null>(null);

  const load = () => finance.reconcileStatus().then(setStatus).catch((err) => toast.error(apiError(err, "No se pudo cargar la conciliación")));
  useEffect(() => {
    load();
  }, []);

  const run = async () => {
    setConfirm(false);
    setRunning(true);
    try {
      const r = await finance.reconcile(500);
      setResult(r);
      if (r.busy) toast.info("Ya hay una conciliación en curso");
      else toast.success(`${r.recorded} pago(s) registrados`);
      load();
    } catch (err) {
      toast.error(apiError(err, "No se pudo conciliar"));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard icon={CreditCard} title="Pasarelas de pago" description="Cada pago aprobado se registra solo: ingreso, comisión, retenciones y, si ocurre, el reembolso o contracargo.">
        <ul className="divide-y divide-border">
          {(status?.providers ?? []).map((p) => (
            <li key={p.key} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">{p.label}</p>
                <p className="text-xs text-muted-foreground">
                  {p.role ? ROLE_LABEL[p.role] : p.available ? "Sin asignar" : "Integración pendiente"}
                  {p.currencies.length > 0 && ` · ${p.currencies.join(", ")}`}
                </p>
              </div>
              {p.enabled ? <Pill tone="success" icon={CheckCircle2}>Activa</Pill> : p.available ? <Pill tone="warning">Sin credenciales</Pill> : <Pill>No disponible</Pill>}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          La pasarela internacional se elige con la variable <code>PAYMENTS_INTERNATIONAL_PROVIDER</code> cuando su integración esté lista.
        </p>
      </SectionCard>

      <SectionCard
        icon={RefreshCw}
        title="Conciliación"
        description="Revisa que cada venta pagada tenga su ingreso en el libro. Se ejecuta sola cada día a las 5:00 a. m.; también registra los pagos anteriores al módulo."
        action={
          canWrite && (
            <button type="button" className={`${btnPrimary} shrink-0 whitespace-nowrap`} disabled={running || !status?.missing} onClick={() => setConfirm(true)}>
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Registrar pendientes
            </button>
          )
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border p-4">
            <p className="text-xs text-muted-foreground">Ventas pagadas sin registrar</p>
            <p className={`mt-1 text-2xl font-extrabold ${status?.missing ? "text-amber-600" : "text-foreground"}`}>{status?.missing ?? "—"}</p>
          </div>
          <div className="rounded-2xl border border-border p-4">
            <p className="text-xs text-muted-foreground">Diferencias de monto</p>
            <p className={`mt-1 text-2xl font-extrabold ${status?.mismatches.length ? "text-red-600" : "text-foreground"}`}>{status?.mismatches.length ?? "—"}</p>
          </div>
        </div>

        {result && !result.busy && (
          <div className="mt-4 rounded-2xl bg-muted/50 p-4 text-sm">
            <p className="text-foreground">
              Revisados {result.checked}, registrados {result.recorded}. Quedan {result.remaining ?? 0} pendientes.
            </p>
            {result.failed.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-red-600">
                {result.failed.slice(0, 20).map((f) => (
                  <li key={f.paymentId}>
                    Pago {f.paymentId}: {f.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {(status?.mismatches.length ?? 0) > 0 && (
          <div className="mt-4">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <AlertTriangle className="h-4 w-4 text-red-600" /> Pagos cuyo monto no coincide con la venta
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Movimiento</th>
                  <th className="py-2 font-medium">Pago</th>
                  <th className="py-2 text-right font-medium">Cobrado</th>
                  <th className="py-2 text-right font-medium">Esperado</th>
                </tr>
              </thead>
              <tbody>
                {status!.mismatches.map((m) => (
                  <tr key={m.entryId} className="border-b border-border last:border-0">
                    <td className="py-2 font-mono text-xs">{m.entryNumber}</td>
                    <td className="py-2 text-xs text-muted-foreground">
                      {m.paymentId} · {m.sale.kind === "subscription" ? "Plan" : "Paquete"}
                    </td>
                    <td className="py-2 text-right">{formatMoney(m.recordedMinor)}</td>
                    <td className="py-2 text-right">{formatMoney(m.expectedMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">El libro refleja lo que realmente cobró la pasarela. Revisa con el contador si se debe registrar un ajuste.</p>
          </div>
        )}
      </SectionCard>

      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={run}
        title="Registrar pagos pendientes"
        description={`Se consultarán en la pasarela hasta 500 de las ${status?.missing ?? 0} ventas pagadas sin registrar y se crearán sus movimientos. Las que ya estén registradas no se repiten.`}
        confirmLabel="Registrar"
      />
    </div>
  );
}
