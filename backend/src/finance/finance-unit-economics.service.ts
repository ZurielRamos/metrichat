import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FinanceFxService } from './finance-fx.service';
import { isIsoDate, todayBogota } from './finance-money';

const TZ = 'America/Bogota';
const SIGNED = `CASE WHEN e.reverses_entry_id IS NULL THEN e.amount_base_minor ELSE -e.amount_base_minor END`;
const n = (v: unknown) => Number(v ?? 0);
const usd = (v: unknown) => Math.round(Number(v ?? 0) * 1e6) / 1e6;
/** USD → COP en centavos. */
const copMinor = (usdAmount: number, rate: number | null) => (rate ? Math.round(usdAmount * rate * 100) : null);

export interface TenantRow {
  tenantId: string;
  name: string;
  plan: string;
  revenueMinor: number;
  attributedCostsMinor: number;
  aiCostUsd: number;
  aiCostMinor: number | null;
  aiCalls: number;
  creditsConsumed: number;
  aiCreditsConsumed: number;
  grossMarginMinor: number | null;
  marginPct: number | null;
}

/**
 * Margen real: lo que paga cada cuenta frente a lo que cuesta atenderla.
 *
 *  - Ingresos y costos atribuidos (comisiones, reembolsos): movimientos confirmados del libro con la cuenta.
 *  - Costo de IA: `usage_costs` (lo que cobró OpenRouter por cada llamada), convertido a COP con la TRM
 *    del día de cada llamada.
 *  - Créditos consumidos: `credit_transactions` (consumos menos devoluciones).
 *  - Plan: el plan vigente de la cuenta (o el último que tuvo).
 *
 * Importante: el ingreso se reconoce en la fecha del pago. Un plan anual pagado en un mes aparece entero
 * en ese mes; para comparar, usa rangos de varios meses.
 */
@Injectable()
export class FinanceUnitEconomicsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly fx: FinanceFxService,
  ) {}

  async report(fromIn?: string, toIn?: string) {
    if (!isIsoDate(fromIn) || !isIsoDate(toIn)) throw new BadRequestException('Indica el rango de fechas (AAAA-MM-DD)');
    if (fromIn > toIn) throw new BadRequestException('La fecha "desde" es posterior a "hasta"');
    const from = fromIn;
    const to = toIn;
    // Rango de instantes [from 00:00, to+1 00:00) en hora de Colombia.
    const range = [from, to];
    const tsWhere = (col: string) => `${col} >= ($1::date)::timestamp AT TIME ZONE '${TZ}' AND ${col} < ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'`;

    // Tasa para los días sin TRM guardada: la del fin del rango y, si no hay, la de hoy.
    let fallbackRate: number | null = null;
    for (const date of [to <= todayBogota() ? to : todayBogota(), todayBogota()]) {
      try {
        fallbackRate = (await this.fx.rateToBase('USD', date)).rate;
        break;
      } catch {
        fallbackRate = null;
      }
    }

    const [ledger, ai, credits, plans, names, bySource, byModel, packages, paidAi] = await Promise.all([
      this.ds.query(
        `SELECT e.tenant_id,
                COALESCE(SUM(CASE WHEN e.kind = 'income' THEN ${SIGNED} END), 0) AS revenue,
                COALESCE(SUM(CASE WHEN e.kind = 'expense' THEN ${SIGNED} END), 0) AS costs
           FROM finance_entries e
          WHERE e.status = 'posted' AND e.tenant_id IS NOT NULL AND e.accrual_date BETWEEN $1 AND $2
          GROUP BY e.tenant_id`,
        range,
      ),
      this.ds.query(
        `SELECT u.tenant_id, COUNT(*)::int AS calls,
                COALESCE(SUM(u.cost_usd), 0) AS usd,
                SUM(u.cost_usd * COALESCE(r.rate, $3::numeric)) AS cop,
                COUNT(*) FILTER (WHERE u.cost_usd IS NULL)::int AS unpriced,
                COUNT(*) FILTER (WHERE u.cost_estimated)::int AS estimated
           FROM usage_costs u
           LEFT JOIN LATERAL (
             SELECT f.rate FROM fx_rates f
              WHERE f.from_currency = 'USD' AND f.to_currency = 'COP' AND f.rate_date <= (u.occurred_at AT TIME ZONE '${TZ}')::date
              ORDER BY f.rate_date DESC LIMIT 1
           ) r ON true
          WHERE u.category = 'ai' AND ${tsWhere('u.occurred_at')}
          GROUP BY u.tenant_id`,
        [...range, fallbackRate],
      ),
      this.ds.query(
        `SELECT t.tenant_id,
                -COALESCE(SUM(t.amount), 0) AS consumed,
                -COALESCE(SUM(t.amount) FILTER (WHERE t.source = 'flow_ai'), 0) AS ai_consumed
           FROM credit_transactions t
          WHERE t.type IN ('consume', 'refund') AND ${tsWhere('t.created_at')}
          GROUP BY t.tenant_id`,
        range,
      ),
      this.ds.query(
        `SELECT DISTINCT ON (s.tenant_id) s.tenant_id, p.name AS plan, p.price_usd, p.credits_per_month
           FROM tenant_subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
          WHERE s.status IN ('active', 'expired', 'replaced')
          ORDER BY s.tenant_id, (s.status = 'active') DESC, s.created_at DESC`,
      ),
      this.ds.query(`SELECT id, name, plan_status FROM tenants`),
      this.ds.query(
        `SELECT u.source, COUNT(*)::int AS calls, COALESCE(SUM(u.cost_usd), 0) AS usd
           FROM usage_costs u WHERE u.category = 'ai' AND ${tsWhere('u.occurred_at')}
          GROUP BY u.source ORDER BY usd DESC`,
        range,
      ),
      this.ds.query(
        `SELECT COALESCE(u.model, 'desconocido') AS model, COUNT(*)::int AS calls, COALESCE(SUM(u.cost_usd), 0) AS usd,
                COALESCE(SUM(u.units_in), 0) AS tokens_in, COALESCE(SUM(u.units_out), 0) AS tokens_out
           FROM usage_costs u WHERE u.category = 'ai' AND ${tsWhere('u.occurred_at')}
          GROUP BY 1 ORDER BY usd DESC LIMIT 20`,
        range,
      ),
      this.ds.query(`SELECT MIN(price_usd / credits * 1000) AS min, MAX(price_usd / credits * 1000) AS max FROM credit_packages WHERE is_active AND credits > 0`),
      this.ds.query(
        `SELECT COALESCE(SUM(${SIGNED}), 0) AS total
           FROM finance_entries e JOIN finance_categories c ON c.id = e.category_id
          WHERE e.status = 'posted' AND c.code = 'expense.ai_apis' AND e.accrual_date BETWEEN $1 AND $2`,
        range,
      ),
    ]);

    const nameOf = new Map<string, { name: string; status: string }>(names.map((t: any) => [t.id, { name: t.name, status: t.plan_status }]));
    const planOf = new Map<string, any>(plans.map((p: any) => [p.tenant_id, p]));
    const ledgerOf = new Map<string, any>(ledger.map((r: any) => [r.tenant_id, r]));
    const aiOf = new Map<string, any>(ai.filter((r: any) => r.tenant_id).map((r: any) => [r.tenant_id, r]));
    const creditsOf = new Map<string, any>(credits.map((r: any) => [r.tenant_id, r]));
    const ids = new Set<string>([...ledgerOf.keys(), ...aiOf.keys(), ...creditsOf.keys()]);

    const planLabel = (id: string) => {
      const p = planOf.get(id);
      if (p) return p.plan as string;
      return nameOf.get(id)?.status === 'trial' || nameOf.get(id)?.status === 'expired' ? 'Prueba gratis' : 'Sin plan';
    };

    const byTenant: TenantRow[] = [...ids].map((id) => {
      const l = ledgerOf.get(id);
      const a = aiOf.get(id);
      const c = creditsOf.get(id);
      const revenue = n(l?.revenue);
      const costs = n(l?.costs);
      const aiMinor = a ? (a.cop == null ? (n(a.usd) > 0 ? null : 0) : Math.round(n(a.cop) * 100)) : 0;
      const margin = aiMinor == null ? null : revenue - costs - aiMinor;
      return {
        tenantId: id,
        name: nameOf.get(id)?.name ?? 'Cuenta eliminada',
        plan: planLabel(id),
        revenueMinor: revenue,
        attributedCostsMinor: costs,
        aiCostUsd: usd(a?.usd),
        aiCostMinor: aiMinor,
        aiCalls: a?.calls ?? 0,
        creditsConsumed: Math.round(n(c?.consumed) * 100) / 100,
        aiCreditsConsumed: Math.round(n(c?.ai_consumed) * 100) / 100,
        grossMarginMinor: margin,
        marginPct: margin != null && revenue > 0 ? Math.round((margin / revenue) * 1000) / 10 : null,
      };
    });
    byTenant.sort((x, y) => (x.grossMarginMinor ?? -Infinity) - (y.grossMarginMinor ?? -Infinity));

    // Por plan.
    const planGroups = new Map<string, TenantRow[]>();
    for (const t of byTenant) planGroups.set(t.plan, [...(planGroups.get(t.plan) ?? []), t]);
    const planPrice = new Map<string, any>(plans.map((p: any) => [p.plan, p]));
    const byPlan = [...planGroups.entries()].map(([plan, rows]) => {
      const sum = (k: keyof TenantRow) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
      const revenue = sum('revenueMinor');
      const aiCost = rows.some((r) => r.aiCostMinor == null) ? null : sum('aiCostMinor');
      const margin = aiCost == null ? null : revenue - sum('attributedCostsMinor') - aiCost;
      const p = planPrice.get(plan);
      return {
        plan,
        tenants: rows.length,
        revenueMinor: revenue,
        attributedCostsMinor: sum('attributedCostsMinor'),
        aiCostUsd: usd(sum('aiCostUsd')),
        aiCostMinor: aiCost,
        creditsConsumed: Math.round(sum('creditsConsumed') * 100) / 100,
        grossMarginMinor: margin,
        marginPct: margin != null && revenue > 0 ? Math.round((margin / revenue) * 1000) / 10 : null,
        aiCostPerTenantUsd: rows.length ? usd(sum('aiCostUsd') / rows.length) : 0,
        /** Precio de lista de 1.000 créditos del plan (USD). */
        pricePer1000CreditsUsd: p && n(p.credits_per_month) > 0 ? Math.round((n(p.price_usd) / n(p.credits_per_month)) * 1000 * 100) / 100 : null,
      };
    });
    byPlan.sort((a, b) => b.revenueMinor - a.revenueMinor);

    // Totales.
    const totalUsd = ai.reduce((s: number, r: any) => s + n(r.usd), 0);
    const totalCopRaw = ai.reduce((s: number, r: any) => s + (r.cop == null ? NaN : n(r.cop)), 0);
    const totalAiMinor = Number.isNaN(totalCopRaw) ? copMinor(totalUsd, fallbackRate) : Math.round(totalCopRaw * 100);
    const revenue = byTenant.reduce((s, r) => s + r.revenueMinor, 0);
    const attributed = byTenant.reduce((s, r) => s + r.attributedCostsMinor, 0);
    const aiCredits = byTenant.reduce((s, r) => s + r.aiCreditsConsumed, 0);
    const margin = totalAiMinor == null ? null : revenue - attributed - totalAiMinor;
    // Solo la IA de los flujos cobra créditos por tokens: se compara su costo con esos créditos.
    const flowAiUsd = bySource.filter((r: any) => String(r.source).startsWith('flow_ai')).reduce((s: number, r: any) => s + n(r.usd), 0);
    const per1000Usd = aiCredits > 0 ? usd((flowAiUsd / aiCredits) * 1000) : null;

    return {
      from,
      to,
      fx: { fallbackRate },
      totals: {
        revenueMinor: revenue,
        attributedCostsMinor: attributed,
        aiCostUsd: usd(totalUsd),
        aiCostMinor: totalAiMinor,
        grossMarginMinor: margin,
        marginPct: margin != null && revenue > 0 ? Math.round((margin / revenue) * 1000) / 10 : null,
        aiCalls: ai.reduce((s: number, r: any) => s + r.calls, 0),
        unpricedCalls: ai.reduce((s: number, r: any) => s + r.unpriced, 0),
        estimatedCalls: ai.reduce((s: number, r: any) => s + r.estimated, 0),
        platformAiCostUsd: usd(ai.filter((r: any) => !r.tenant_id).reduce((s: number, r: any) => s + n(r.usd), 0)),
        creditsConsumed: Math.round(byTenant.reduce((s, r) => s + r.creditsConsumed, 0) * 100) / 100,
        aiCreditsConsumed: Math.round(aiCredits * 100) / 100,
        /** Costo real de IA de los flujos por cada 1.000 créditos de IA cobrados. */
        aiCostPer1000CreditsUsd: per1000Usd,
        salePricePer1000CreditsUsd: { min: packages[0]?.min != null ? Math.round(n(packages[0].min) * 100) / 100 : null, max: packages[0]?.max != null ? Math.round(n(packages[0].max) * 100) / 100 : null },
        /** Lo que se registró en el libro como pagado a proveedores de IA (categoría APIs de IA). */
        paidToAiProvidersMinor: n(paidAi[0]?.total),
      },
      byTenant,
      byPlan,
      bySource: bySource.map((r: any) => ({ source: r.source, calls: r.calls, costUsd: usd(r.usd) })),
      byModel: byModel.map((r: any) => ({ model: r.model, calls: r.calls, costUsd: usd(r.usd), tokensIn: n(r.tokens_in), tokensOut: n(r.tokens_out) })),
    };
  }
}
