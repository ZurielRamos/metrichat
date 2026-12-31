import { useEffect, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Clock, Scale } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { FilterChips, SectionCard, StatTile } from "@/components/ui/module-ui";
import { apiError, finance, formatMoney, monthRange, todayBogota, type Summary } from "@/services/finance";
import { fieldClass } from "./shared";

type Preset = "month" | "last" | "year" | "custom";

function presetRange(p: Preset): { from: string; to: string } {
  if (p === "month") return monthRange(0);
  if (p === "last") return monthRange(-1);
  const today = todayBogota();
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}

type Rows = Awaited<ReturnType<typeof finance.byCategory>>;
type VendorRows = Awaited<ReturnType<typeof finance.byVendor>>;
type TenantRows = Awaited<ReturnType<typeof finance.byTenant>>;

export function FinanceSummary() {
  const [preset, setPreset] = useState<Preset>("month");
  const [range, setRange] = useState(presetRange("month"));
  const [summary, setSummary] = useState<Summary | null>(null);
  const [byCategory, setByCategory] = useState<Rows>([]);
  const [byVendor, setByVendor] = useState<VendorRows>([]);
  const [byTenant, setByTenant] = useState<TenantRows>([]);

  useEffect(() => {
    if (preset !== "custom") setRange(presetRange(preset));
  }, [preset]);

  useEffect(() => {
    if (!range.from || !range.to || range.from > range.to) return;
    Promise.all([finance.summary(range.from, range.to), finance.byCategory(range.from, range.to), finance.byVendor(range.from, range.to), finance.byTenant(range.from, range.to)])
      .then(([s, c, v, t]) => {
        setSummary(s);
        setByCategory(c);
        setByVendor(v);
        setByTenant(t);
      })
      .catch((err) => toast.error(apiError(err, "No se pudo cargar el resumen")));
  }, [range.from, range.to]);

  const chart = (summary?.months ?? []).map((m) => ({ period: m.period, Ingresos: m.incomeMinor / 100, Egresos: m.expenseMinor / 100 }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <FilterChips<Preset>
          value={preset}
          onChange={setPreset}
          options={[
            { value: "month", label: "Este mes" },
            { value: "last", label: "Mes pasado" },
            { value: "year", label: "Este año" },
            { value: "custom", label: "Personalizado" },
          ]}
        />
        {preset === "custom" && (
          <div className="flex items-center gap-2">
            <input type="date" aria-label="Desde" className={`${fieldClass} w-40`} value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
            <span className="text-muted-foreground">a</span>
            <input type="date" aria-label="Hasta" className={`${fieldClass} w-40`} value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Ingresos" icon={ArrowDownCircle} tone="success" value={formatMoney(summary?.incomeMinor ?? 0)} />
        <StatTile label="Egresos" icon={ArrowUpCircle} tone="danger" value={formatMoney(summary?.expenseMinor ?? 0)} />
        <StatTile
          label="Resultado neto"
          icon={Scale}
          tone={(summary?.netMinor ?? 0) >= 0 ? "brand" : "danger"}
          value={formatMoney(summary?.netMinor ?? 0)}
          hint={summary?.marginPct != null ? `Margen ${summary.marginPct}%` : undefined}
        />
        <StatTile
          label="Pendiente"
          icon={Clock}
          tone="warning"
          value={formatMoney((summary?.pending.receivableMinor ?? 0) - (summary?.pending.payableMinor ?? 0))}
          hint={`Por cobrar ${formatMoney(summary?.pending.receivableMinor ?? 0)} · por pagar ${formatMoney(summary?.pending.payableMinor ?? 0)}`}
        />
      </div>

      <SectionCard title="Ingresos y egresos por mes" description="Movimientos confirmados, en COP, por fecha de devengo.">
        {chart.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin movimientos en el período.</p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="period" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(v) => new Intl.NumberFormat("es-CO", { notation: "compact" }).format(v)} />
                <Tooltip formatter={(v: number) => formatMoney(Math.round(v * 100))} />
                <Legend />
                <Bar dataKey="Ingresos" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Egresos" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Estado de resultados por categoría">
          <ReportTable
            rows={byCategory.map((r) => ({ key: r.categoryId, label: r.name, hint: r.parent ?? undefined, value: r.kind === "income" ? r.totalMinor : -r.totalMinor }))}
            signed
          />
        </SectionCard>
        <SectionCard title="Gasto por proveedor">
          <ReportTable rows={byVendor.map((r) => ({ key: r.vendorId ?? "none", label: r.name, hint: `${r.entries} mov.`, value: r.totalMinor }))} />
        </SectionCard>
      </div>

      <SectionCard title="Resultado por cuenta" description="Ingresos y costos atribuidos a cada cliente.">
        {byTenant.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay movimientos asociados a cuentas en el período.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">Cuenta</th>
                <th className="py-2 text-right font-medium">Ingresos</th>
                <th className="py-2 text-right font-medium">Costos</th>
                <th className="py-2 text-right font-medium">Neto</th>
              </tr>
            </thead>
            <tbody>
              {byTenant.map((r) => (
                <tr key={r.tenantId} className="border-b border-border last:border-0">
                  <td className="py-2 text-foreground">{r.name}</td>
                  <td className="py-2 text-right">{formatMoney(r.incomeMinor)}</td>
                  <td className="py-2 text-right">{formatMoney(r.expenseMinor)}</td>
                  <td className={`py-2 text-right font-semibold ${r.netMinor < 0 ? "text-red-600" : "text-foreground"}`}>{formatMoney(r.netMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  );
}

function ReportTable({ rows, signed }: { rows: { key: string; label: string; hint?: string; value: number }[]; signed?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Sin datos en el período.</p>;
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center justify-between gap-4 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm text-foreground">{r.label}</p>
            {r.hint && <p className="truncate text-xs text-muted-foreground">{r.hint}</p>}
          </div>
          <span className={`shrink-0 text-sm font-semibold ${signed && r.value < 0 ? "text-red-600" : signed ? "text-green-700 dark:text-green-400" : "text-foreground"}`}>
            {formatMoney(Math.abs(r.value))}
          </span>
        </li>
      ))}
    </ul>
  );
}
