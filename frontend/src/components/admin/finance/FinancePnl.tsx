import { Fragment, useEffect, useState } from "react";
import { toast } from "sonner";
import { FilterChips, SectionCard } from "@/components/ui/module-ui";
import { apiError, finance, formatMoney, monthRange, todayBogota, type Pnl, type PnlLine } from "@/services/finance";
import { fieldClass } from "./shared";

type Preset = "month" | "quarter" | "year" | "custom";

function presetRange(p: Preset) {
  const today = todayBogota();
  if (p === "month") return monthRange(-1);
  if (p === "quarter") return { from: monthRange(-3).from, to: monthRange(-1).to };
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}

const monthLabel = (p: string) => new Date(`${p}-01T12:00:00Z`).toLocaleDateString("es-CO", { month: "short", year: "2-digit", timeZone: "UTC" });

function Variation({ value, inverse }: { value: number | null; inverse?: boolean }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  const good = inverse ? value <= 0 : value >= 0;
  return <span className={good ? "text-green-700 dark:text-green-400" : "text-red-600"}>{value > 0 ? "+" : ""}{value}%</span>;
}

/** Estado de resultados por categoría, mes a mes y frente al período anterior. */
export function FinancePnl() {
  const [preset, setPreset] = useState<Preset>("quarter");
  const [range, setRange] = useState(presetRange("quarter"));
  const [data, setData] = useState<Pnl | null>(null);

  useEffect(() => {
    if (preset !== "custom") setRange(presetRange(preset));
  }, [preset]);

  useEffect(() => {
    if (!range.from || !range.to || range.from > range.to) return;
    finance
      .pnl(range.from, range.to)
      .then(setData)
      .catch((err) => toast.error(apiError(err, "No se pudo cargar el estado de resultados")));
  }, [range.from, range.to]);

  const section = (kind: "income" | "expense", lines: PnlLine[]) => {
    const rows = lines.filter((l) => l.kind === kind);
    const total = kind === "income" ? data!.totals.incomeMinor : data!.totals.expenseMinor;
    const prev = kind === "income" ? data!.totals.previousIncomeMinor : data!.totals.previousExpenseMinor;
    const pct = kind === "income" ? data!.totals.incomeVariationPct : data!.totals.expenseVariationPct;
    return (
      <Fragment key={kind}>
        <tr className="bg-muted/40">
          <td colSpan={data!.months.length + 4} className="px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            {kind === "income" ? "Ingresos" : "Egresos"}
          </td>
        </tr>
        {rows.length === 0 && (
          <tr>
            <td colSpan={data!.months.length + 4} className="px-3 py-2 text-sm text-muted-foreground">Sin movimientos.</td>
          </tr>
        )}
        {rows.map((l) => (
          <tr key={l.categoryId} className="border-b border-border">
            <td className="px-3 py-2">
              <p className="text-foreground">{l.name}</p>
              <p className="font-mono text-[11px] text-muted-foreground">{l.accountCode ?? "sin cuenta"}</p>
            </td>
            {data!.months.map((m) => (
              <td key={m} className="px-3 py-2 text-right">{l.byMonth[m] ? formatMoney(l.byMonth[m]) : "—"}</td>
            ))}
            <td className="px-3 py-2 text-right font-semibold">{formatMoney(l.totalMinor)}</td>
            <td className="px-3 py-2 text-right text-muted-foreground">{formatMoney(l.previousMinor)}</td>
            <td className="px-3 py-2 text-right"><Variation value={l.variationPct} inverse={kind === "expense"} /></td>
          </tr>
        ))}
        <tr className="border-b-2 border-border font-semibold">
          <td className="px-3 py-2">Total {kind === "income" ? "ingresos" : "egresos"}</td>
          {data!.monthTotals.map((m) => (
            <td key={m.period} className="px-3 py-2 text-right">{formatMoney(kind === "income" ? m.incomeMinor : m.expenseMinor)}</td>
          ))}
          <td className="px-3 py-2 text-right">{formatMoney(total)}</td>
          <td className="px-3 py-2 text-right text-muted-foreground">{formatMoney(prev)}</td>
          <td className="px-3 py-2 text-right"><Variation value={pct} inverse={kind === "expense"} /></td>
        </tr>
      </Fragment>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <FilterChips<Preset>
          value={preset}
          onChange={setPreset}
          options={[
            { value: "month", label: "Mes pasado" },
            { value: "quarter", label: "Últimos 3 meses cerrados" },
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

      <SectionCard
        title="Estado de resultados"
        description={data ? `Movimientos confirmados por fecha de devengo, en COP. Se compara con ${data.previous.from} a ${data.previous.to}.` : undefined}
      >
        {!data ? null : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 520 + data.months.length * 110 }}>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Categoría</th>
                  {data.months.map((m) => (
                    <th key={m} className="px-3 py-2 text-right font-medium capitalize">{monthLabel(m)}</th>
                  ))}
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                  <th className="px-3 py-2 text-right font-medium">Período anterior</th>
                  <th className="px-3 py-2 text-right font-medium">Variación</th>
                </tr>
              </thead>
              <tbody>
                {section("income", data.lines)}
                {section("expense", data.lines)}
                <tr className="text-base font-extrabold">
                  <td className="px-3 py-3">Resultado neto</td>
                  {data.monthTotals.map((m) => (
                    <td key={m.period} className={`px-3 py-3 text-right ${m.netMinor < 0 ? "text-red-600" : "text-foreground"}`}>{formatMoney(m.netMinor)}</td>
                  ))}
                  <td className={`px-3 py-3 text-right ${data.totals.netMinor < 0 ? "text-red-600" : "text-foreground"}`}>{formatMoney(data.totals.netMinor)}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{formatMoney(data.totals.previousNetMinor)}</td>
                  <td className="px-3 py-3 text-right"><Variation value={data.totals.netVariationPct} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
