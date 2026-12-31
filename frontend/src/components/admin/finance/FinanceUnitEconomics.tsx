import { useEffect, useState } from "react";
import { AlertTriangle, BrainCircuit, Coins, Scale, Wallet } from "lucide-react";
import { toast } from "sonner";
import { FilterChips, SectionCard, StatTile } from "@/components/ui/module-ui";
import { apiError, finance, formatMoney, formatUsd, monthRange, todayBogota, type UnitEconomics } from "@/services/finance";
import { fieldClass } from "./shared";

type Preset = "month" | "last" | "quarter" | "year" | "custom";

function presetRange(p: Preset): { from: string; to: string } {
  if (p === "month") return monthRange(0);
  if (p === "last") return monthRange(-1);
  const today = todayBogota();
  if (p === "quarter") return { from: monthRange(-2).from, to: today };
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}

const SOURCE_LABELS: Record<string, string> = {
  flow_ai_conversation: "Conversación con IA (flujos)",
  flow_ai_extraction: "Extracción de datos (flujos)",
  flow_ai_generation: "Generación de texto (flujos)",
  flow_ai_transcription: "Transcripción de audios (flujos)",
  automation_ai: "IA en automatizaciones",
};

const money = (minor: number | null) => (minor == null ? "Sin tasa" : formatMoney(minor));
const marginClass = (v: number | null) => (v == null ? "text-muted-foreground" : v < 0 ? "text-red-600 font-semibold" : "text-foreground font-semibold");

/** Margen por cuenta y por plan: lo que paga cada cuenta frente a lo que cuesta su IA. */
export function FinanceUnitEconomics() {
  const [preset, setPreset] = useState<Preset>("quarter");
  const [range, setRange] = useState(presetRange("quarter"));
  const [data, setData] = useState<UnitEconomics | null>(null);

  useEffect(() => {
    if (preset !== "custom") setRange(presetRange(preset));
  }, [preset]);

  useEffect(() => {
    if (!range.from || !range.to || range.from > range.to) return;
    finance
      .unitEconomics(range.from, range.to)
      .then(setData)
      .catch((err) => toast.error(apiError(err, "No se pudo cargar el margen")));
  }, [range.from, range.to]);

  const t = data?.totals;
  const sale = t?.salePricePer1000CreditsUsd;
  const losing = (data?.byTenant ?? []).filter((r) => r.grossMarginMinor != null && r.grossMarginMinor < 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <FilterChips<Preset>
          value={preset}
          onChange={setPreset}
          options={[
            { value: "month", label: "Este mes" },
            { value: "last", label: "Mes pasado" },
            { value: "quarter", label: "Últimos 3 meses" },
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
        <StatTile label="Ingresos de cuentas" icon={Wallet} tone="success" value={formatMoney(t?.revenueMinor ?? 0)} hint="Pagos atribuidos a cada cuenta" />
        <StatTile label="Costo real de IA" icon={BrainCircuit} tone="danger" value={money(t?.aiCostMinor ?? 0)} hint={`${formatUsd(t?.aiCostUsd ?? 0)} · ${t?.aiCalls ?? 0} llamadas`} />
        <StatTile
          label="Margen bruto"
          icon={Scale}
          tone={(t?.grossMarginMinor ?? 0) < 0 ? "danger" : "brand"}
          value={money(t?.grossMarginMinor ?? 0)}
          hint={t?.marginPct != null ? `${t.marginPct}% de los ingresos` : "Sin ingresos en el período"}
        />
        <StatTile
          label="IA por 1.000 créditos"
          icon={Coins}
          tone="warning"
          value={t?.aiCostPer1000CreditsUsd != null ? formatUsd(t.aiCostPer1000CreditsUsd, 2) : "—"}
          hint={sale?.min != null ? `Precio de venta en paquetes: ${formatUsd(sale.min)} a ${formatUsd(sale.max ?? sale.min)}` : "Costo real frente a los créditos de IA cobrados"}
        />
      </div>

      {t && (t.unpricedCalls > 0 || t.estimatedCalls > 0 || data?.fx.fallbackRate == null) && (
        <p className="flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {t.estimatedCalls > 0 && `${t.estimatedCalls} llamada(s) tienen el costo estimado con la tarifa del modelo. `}
            {t.unpricedCalls > 0 && `${t.unpricedCalls} llamada(s) no tienen costo conocido y no se suman. `}
            {data?.fx.fallbackRate == null && "No hay TRM disponible: algunos costos no se pudieron pasar a COP."}
          </span>
        </p>
      )}

      <SectionCard title="Control: consumo medido frente a lo pagado" description="El gasto contable de IA es lo que se paga al proveedor (recargas de OpenRouter, categoría APIs de IA). Aquí se compara con el consumo medido.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Metric label="Consumo medido" value={money(t?.aiCostMinor ?? 0)} hint={formatUsd(t?.aiCostUsd ?? 0)} />
          <Metric label="Pagado a proveedores de IA" value={formatMoney(t?.paidToAiProvidersMinor ?? 0)} hint="Movimientos del libro" />
          <Metric label="Uso sin cuenta (interno)" value={formatUsd(t?.platformAiCostUsd ?? 0)} hint="IA usada por la plataforma" />
        </div>
      </SectionCard>

      <SectionCard title="Margen por plan" description="El ingreso se reconoce en la fecha de pago: un plan anual pagado en un mes aparece completo en ese mes. Compara rangos de varios meses.">
        {(data?.byPlan.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">Sin datos en el período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Plan</th>
                  <th className="py-2 text-right font-medium">Cuentas</th>
                  <th className="py-2 text-right font-medium">Ingresos</th>
                  <th className="py-2 text-right font-medium">Costo IA</th>
                  <th className="py-2 text-right font-medium">IA por cuenta</th>
                  <th className="py-2 text-right font-medium">Precio 1.000 créditos</th>
                  <th className="py-2 text-right font-medium">Margen</th>
                </tr>
              </thead>
              <tbody>
                {data!.byPlan.map((p) => (
                  <tr key={p.plan} className="border-b border-border last:border-0">
                    <td className="py-2 text-foreground">{p.plan}</td>
                    <td className="py-2 text-right">{p.tenants}</td>
                    <td className="py-2 text-right">{formatMoney(p.revenueMinor)}</td>
                    <td className="py-2 text-right">{money(p.aiCostMinor)}</td>
                    <td className="py-2 text-right">{formatUsd(p.aiCostPerTenantUsd)}</td>
                    <td className="py-2 text-right">{p.pricePer1000CreditsUsd != null ? formatUsd(p.pricePer1000CreditsUsd) : "—"}</td>
                    <td className={`py-2 text-right ${marginClass(p.grossMarginMinor)}`}>
                      {money(p.grossMarginMinor)}
                      {p.marginPct != null && <span className="ml-1 text-xs font-normal text-muted-foreground">({p.marginPct}%)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Margen por cuenta"
        description={losing.length ? `${losing.length} cuenta(s) cuestan más de lo que pagan en el período. Aparecen primero.` : "Ordenadas de menor a mayor margen."}
      >
        {(data?.byTenant.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">Sin datos en el período.</p>
        ) : (
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 bg-card">
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">Cuenta</th>
                  <th className="py-2 font-medium">Plan</th>
                  <th className="py-2 text-right font-medium">Ingresos</th>
                  <th className="py-2 text-right font-medium">Comisiones y reembolsos</th>
                  <th className="py-2 text-right font-medium">Costo IA</th>
                  <th className="py-2 text-right font-medium">Créditos usados</th>
                  <th className="py-2 text-right font-medium">Margen</th>
                </tr>
              </thead>
              <tbody>
                {data!.byTenant.map((r) => (
                  <tr key={r.tenantId} className="border-b border-border last:border-0">
                    <td className="py-2 text-foreground">{r.name}</td>
                    <td className="py-2 text-muted-foreground">{r.plan}</td>
                    <td className="py-2 text-right">{formatMoney(r.revenueMinor)}</td>
                    <td className="py-2 text-right">{formatMoney(r.attributedCostsMinor)}</td>
                    <td className="py-2 text-right">
                      {money(r.aiCostMinor)}
                      <span className="block text-[11px] text-muted-foreground">{formatUsd(r.aiCostUsd)}</span>
                    </td>
                    <td className="py-2 text-right">
                      {new Intl.NumberFormat("es-CO").format(r.creditsConsumed)}
                      {r.aiCreditsConsumed > 0 && <span className="block text-[11px] text-muted-foreground">IA {new Intl.NumberFormat("es-CO").format(r.aiCreditsConsumed)}</span>}
                    </td>
                    <td className={`py-2 text-right ${marginClass(r.grossMarginMinor)}`}>
                      {money(r.grossMarginMinor)}
                      {r.marginPct != null && <span className="block text-[11px] font-normal text-muted-foreground">{r.marginPct}%</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Costo de IA por uso">
          <CostList rows={(data?.bySource ?? []).map((s) => ({ key: s.source, label: SOURCE_LABELS[s.source] ?? s.source, hint: `${s.calls} llamadas`, usd: s.costUsd }))} />
        </SectionCard>
        <SectionCard title="Costo de IA por modelo">
          <CostList
            rows={(data?.byModel ?? []).map((m) => ({
              key: m.model,
              label: m.model,
              hint: `${m.calls} llamadas · ${new Intl.NumberFormat("es-CO", { notation: "compact" }).format(m.tokensIn + m.tokensOut)} tokens`,
              usd: m.costUsd,
            }))}
          />
        </SectionCard>
      </div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-extrabold text-foreground">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function CostList({ rows }: { rows: { key: string; label: string; hint: string; usd: number }[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Sin uso de IA en el período.</p>;
  return (
    <ul className="divide-y divide-border">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center justify-between gap-4 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm text-foreground">{r.label}</p>
            <p className="text-xs text-muted-foreground">{r.hint}</p>
          </div>
          <span className="shrink-0 text-sm font-semibold text-foreground">{formatUsd(r.usd, 2)}</span>
        </li>
      ))}
    </ul>
  );
}
