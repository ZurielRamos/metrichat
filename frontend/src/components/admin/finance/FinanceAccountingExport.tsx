import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Lock, Save, Settings2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { NumberTextField } from "@/components/ui/number-field";
import { Pill, SectionCard, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import {
  apiError,
  finance,
  formatMoney,
  monthRange,
  type AccountingExport,
  type AccountingPreview,
  type AccountingSettings,
} from "@/services/finance";
import { fieldClass, labelClass } from "./shared";

const ACCOUNT_FIELDS: { key: keyof Omit<AccountingSettings, "counterpartByProvider" | "voucherType" | "costCenter">; label: string; hint: string }[] = [
  { key: "counterpartDefault", label: "Banco o caja", hint: "Contrapartida de los movimientos manuales y recurrentes" },
  { key: "vatGenerated", label: "IVA generado", hint: "Separa el IVA de los ingresos" },
  { key: "vatDeductible", label: "IVA descontable", hint: "Separa el IVA de los gastos" },
  { key: "withholdingPayable", label: "Retenciones por pagar", hint: "Las que la empresa practica a proveedores" },
  { key: "withholdingReceivable", label: "Retenciones a favor", hint: "Las que los clientes le practican a la empresa" },
];

/** Exportación para el contador: cuentas, validación y Excel de comprobantes. */
export function FinanceAccountingExport({ canConfigure }: { canConfigure: boolean }) {
  const [settings, setSettings] = useState<AccountingSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [range, setRange] = useState(() => monthRange(-1));
  const [preview, setPreview] = useState<AccountingPreview | null>(null);
  const [exporting, setExporting] = useState(false);
  const [history, setHistory] = useState<AccountingExport[]>([]);

  const loadPreview = useCallback(() => {
    if (!range.from || !range.to || range.from > range.to) return;
    finance.accountingPreview(range.from, range.to).then(setPreview).catch((err) => toast.error(apiError(err, "No se pudo validar la exportación")));
  }, [range.from, range.to]);

  useEffect(() => {
    finance.accountingSettings().then(setSettings).catch((err) => toast.error(apiError(err, "No se pudo cargar la configuración")));
    finance.accountingExports().then(setHistory).catch(() => {});
  }, []);
  useEffect(() => loadPreview(), [loadPreview]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      setSettings(await finance.saveAccountingSettings(settings));
      toast.success("Cuentas guardadas");
      loadPreview();
    } catch (err) {
      toast.error(apiError(err, "No se pudieron guardar las cuentas"));
    } finally {
      setSaving(false);
    }
  };

  const runExport = async () => {
    setExporting(true);
    try {
      await finance.accountingExport(range.from, range.to);
      toast.success("Exportación generada");
      loadPreview();
      setHistory(await finance.accountingExports());
    } catch (err) {
      // La respuesta de error llega como Blob: se lee para mostrar el motivo.
      const data = (err as { response?: { data?: Blob } })?.response?.data;
      let message = "No se pudo exportar";
      if (data instanceof Blob) {
        try {
          message = JSON.parse(await data.text()).message ?? message;
        } catch {
          /* sin detalle */
        }
      }
      toast.error(message);
    } finally {
      setExporting(false);
    }
  };

  const set = (patch: Partial<AccountingSettings>) => setSettings((s) => (s ? { ...s, ...patch } : s));

  return (
    <div className="space-y-6">
      <SectionCard
        icon={Settings2}
        title="Cuentas contables"
        description="Las define el contador según el PUC de la empresa. La cuenta de cada categoría se asigna en Categorías y proveedores."
        action={
          canConfigure && (
            <button type="button" className={btnPrimary} onClick={save} disabled={saving || !settings}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
            </button>
          )
        }
      >
        {settings && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="a-voucher">Tipo de comprobante</label>
              <input id="a-voucher" className={fieldClass} maxLength={10} disabled={!canConfigure} value={settings.voucherType} onChange={(e) => set({ voucherType: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="a-cc">Centro de costo</label>
              <input id="a-cc" className={fieldClass} maxLength={20} disabled={!canConfigure} value={settings.costCenter} onChange={(e) => set({ costCenter: e.target.value })} placeholder="Opcional" />
            </div>
            <div>
              <label className={labelClass} htmlFor="a-mp">Saldo en Mercado Pago</label>
              <NumberTextField
                id="a-mp"
                decimals={0}
                min={0}
                disabled={!canConfigure}
                value={settings.counterpartByProvider.mercadopago ?? ""}
                onChange={(v) => set({ counterpartByProvider: { ...settings.counterpartByProvider, mercadopago: v } })}
                placeholder="Si se deja vacío, usa Banco o caja"
              />
              <p className="mt-1 text-xs text-muted-foreground">Contrapartida de los pagos recibidos por Mercado Pago</p>
            </div>
            {ACCOUNT_FIELDS.map((f) => (
              <div key={f.key}>
                <label className={labelClass} htmlFor={`a-${f.key}`}>{f.label}</label>
                <NumberTextField id={`a-${f.key}`} decimals={0} min={0} disabled={!canConfigure} value={settings[f.key]} onChange={(v) => set({ [f.key]: v } as Partial<AccountingSettings>)} placeholder="Código PUC" />
                <p className="mt-1 text-xs text-muted-foreground">{f.hint}</p>
              </div>
            ))}
          </div>
        )}
        {!canConfigure && <p className="mt-3 text-xs text-muted-foreground">Solo el owner de plataforma puede cambiar las cuentas.</p>}
      </SectionCard>

      <SectionCard
        icon={FileSpreadsheet}
        title="Exportar a Siigo, Alegra u otro software contable"
        description="Genera un Excel con el libro diario en partida doble (hoja Comprobantes), los terceros, los movimientos y el estado de resultados. El contador lo copia en la plantilla de importación de comprobantes de su programa."
      >
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={labelClass} htmlFor="x-from">Desde</label>
            <input id="x-from" type="date" className={`${fieldClass} w-40`} value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
          </div>
          <div>
            <label className={labelClass} htmlFor="x-to">Hasta</label>
            <input id="x-to" type="date" className={`${fieldClass} w-40`} value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
          </div>
          <button type="button" className={btnPrimary} disabled={exporting || !preview?.canExport} onClick={runExport}>
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />} Descargar Excel
          </button>
          <button type="button" className={btnSecondary} onClick={loadPreview}>Validar de nuevo</button>
        </div>

        {preview && (
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap gap-2">
              <Pill>{preview.entries} movimientos</Pill>
              <Pill>{preview.lines} líneas</Pill>
              <Pill tone={preview.balanced ? "success" : "danger"} icon={preview.balanced ? CheckCircle2 : XCircle}>
                Débitos {formatMoney(preview.totalDebitMinor)} · Créditos {formatMoney(preview.totalCreditMinor)}
              </Pill>
              {preview.allClosed ? <Pill tone="success" icon={Lock}>Período cerrado</Pill> : <Pill tone="warning">Hay meses abiertos: los datos pueden cambiar</Pill>}
            </div>
            {preview.lastExport && (
              <p className={`text-xs ${preview.lastExport.changedSince ? "text-red-600" : "text-muted-foreground"}`}>
                Último export de este rango: {new Date(preview.lastExport.createdAt).toLocaleString("es-CO")}.{" "}
                {preview.lastExport.changedSince ? "Los movimientos cambiaron desde entonces: avisa al contador." : "Sin cambios desde entonces."}
              </p>
            )}
            {preview.issues.length > 0 && (
              <ul className="space-y-1.5">
                {preview.issues.map((i) => (
                  <li key={i.message} className={`flex items-start gap-2 text-sm ${i.level === "error" ? "text-red-600" : "text-amber-700 dark:text-amber-400"}`}>
                    {i.level === "error" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span>{i.message} ({i.count})</span>
                  </li>
                ))}
              </ul>
            )}
            {preview.entries === 0 && <p className="text-sm text-muted-foreground">No hay movimientos confirmados en el rango.</p>}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Exportaciones generadas">
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no se ha exportado.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">Fecha</th>
                <th className="py-2 font-medium">Rango</th>
                <th className="py-2 text-right font-medium">Movimientos</th>
                <th className="py-2 text-right font-medium">Total débitos</th>
                <th className="py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id} className="border-b border-border last:border-0">
                  <td className="py-2">{new Date(h.createdAt).toLocaleString("es-CO")}</td>
                  <td className="py-2">{h.fromDate} a {h.toDate}</td>
                  <td className="py-2 text-right">{h.entriesCount}</td>
                  <td className="py-2 text-right">{formatMoney(h.totalDebitMinor)}</td>
                  <td className="py-2">{h.allClosed ? <Pill tone="success">Cerrado</Pill> : <Pill tone="warning">Abierto</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  );
}
