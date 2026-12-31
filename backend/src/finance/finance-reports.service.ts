import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isIsoDate } from './finance-money';

/**
 * Reportes en COP (unidad menor). Reglas comunes:
 *  - Cuentan los movimientos confirmados (`posted`). Un reverso resta su monto.
 *  - Por devengo (`accrual_date`) salvo el flujo de caja, que usa la fecha de pago.
 *  - Lo pendiente se informa aparte como cuentas por cobrar / por pagar.
 */
const SIGNED = `CASE WHEN e.reverses_entry_id IS NULL THEN e.amount_base_minor ELSE -e.amount_base_minor END`;
const INCOME = `CASE WHEN e.kind = 'income' THEN ${SIGNED} ELSE 0 END`;
const EXPENSE = `CASE WHEN e.kind = 'expense' THEN ${SIGNED} ELSE 0 END`;

const n = (v: unknown) => Number(v ?? 0);

@Injectable()
export class FinanceReportsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  private range(from?: string, to?: string): [string, string] {
    if (!isIsoDate(from) || !isIsoDate(to)) throw new BadRequestException('Indica el rango de fechas (desde y hasta, AAAA-MM-DD)');
    if (from > to) throw new BadRequestException('La fecha "desde" es posterior a "hasta"');
    const days = (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000;
    if (days > 366 * 5) throw new BadRequestException('El rango máximo es de 5 años');
    return [from, to];
  }

  /** Totales del período, mes a mes, y lo pendiente. */
  async summary(fromIn?: string, toIn?: string) {
    const [from, to] = this.range(fromIn, toIn);
    const [totals] = await this.ds.query(
      `SELECT COALESCE(SUM(${INCOME}),0) AS income, COALESCE(SUM(${EXPENSE}),0) AS expense, COUNT(*)::int AS entries
       FROM finance_entries e WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2`,
      [from, to],
    );
    const months = await this.ds.query(
      `SELECT to_char(e.accrual_date, 'YYYY-MM') AS period, COALESCE(SUM(${INCOME}),0) AS income, COALESCE(SUM(${EXPENSE}),0) AS expense
       FROM finance_entries e WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2
       GROUP BY 1 ORDER BY 1`,
      [from, to],
    );
    const [pending] = await this.ds.query(
      `SELECT COALESCE(SUM(CASE WHEN e.kind='income' THEN e.amount_base_minor END),0) AS receivable,
              COALESCE(SUM(CASE WHEN e.kind='expense' THEN e.amount_base_minor END),0) AS payable,
              COUNT(*)::int AS entries
       FROM finance_entries e WHERE e.status = 'pending'`,
    );
    const income = n(totals.income);
    const expense = n(totals.expense);
    return {
      currency: 'COP',
      from,
      to,
      incomeMinor: income,
      expenseMinor: expense,
      netMinor: income - expense,
      marginPct: income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : null,
      entries: totals.entries,
      months: months.map((m: any) => ({ period: m.period, incomeMinor: n(m.income), expenseMinor: n(m.expense), netMinor: n(m.income) - n(m.expense) })),
      pending: { receivableMinor: n(pending.receivable), payableMinor: n(pending.payable), entries: pending.entries },
    };
  }

  /** Estado de resultados por categoría (grupo y subcategoría). */
  async byCategory(fromIn?: string, toIn?: string) {
    const [from, to] = this.range(fromIn, toIn);
    const rows = await this.ds.query(
      `SELECT c.id, c.name, c.kind, p.name AS parent_name, COALESCE(SUM(${SIGNED}),0) AS total, COUNT(e.id)::int AS entries
       FROM finance_entries e
       JOIN finance_categories c ON c.id = e.category_id
       LEFT JOIN finance_categories p ON p.id = c.parent_id
       WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2
       GROUP BY c.id, c.name, c.kind, p.name
       ORDER BY c.kind DESC, total DESC`,
      [from, to],
    );
    return rows.map((r: any) => ({ categoryId: r.id, name: r.name, parent: r.parent_name, kind: r.kind, totalMinor: n(r.total), entries: r.entries }));
  }

  /** Gasto (o ingreso) por proveedor/cliente. */
  async byVendor(fromIn?: string, toIn?: string, kind: 'income' | 'expense' = 'expense') {
    const [from, to] = this.range(fromIn, toIn);
    const rows = await this.ds.query(
      `SELECT v.id, COALESCE(v.name, 'Sin proveedor') AS name, COALESCE(SUM(${SIGNED}),0) AS total, COUNT(e.id)::int AS entries
       FROM finance_entries e LEFT JOIN finance_vendors v ON v.id = e.vendor_id
       WHERE e.status = 'posted' AND e.kind = $3 AND e.accrual_date BETWEEN $1 AND $2
       GROUP BY v.id, v.name ORDER BY total DESC LIMIT 100`,
      [from, to, kind === 'income' ? 'income' : 'expense'],
    );
    return rows.map((r: any) => ({ vendorId: r.id, name: r.name, totalMinor: n(r.total), entries: r.entries }));
  }

  /** Ingresos, costos atribuidos y margen por cuenta (cliente). */
  async byTenant(fromIn?: string, toIn?: string) {
    const [from, to] = this.range(fromIn, toIn);
    const rows = await this.ds.query(
      `SELECT t.id, t.name, COALESCE(SUM(${INCOME}),0) AS income, COALESCE(SUM(${EXPENSE}),0) AS expense
       FROM finance_entries e JOIN tenants t ON t.id = e.tenant_id
       WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2
       GROUP BY t.id, t.name ORDER BY income DESC LIMIT 200`,
      [from, to],
    );
    return rows.map((r: any) => ({ tenantId: r.id, name: r.name, incomeMinor: n(r.income), expenseMinor: n(r.expense), netMinor: n(r.income) - n(r.expense) }));
  }

  /**
   * Estado de resultados mes a mes por categoría, con el período anterior de igual duración para
   * comparar (p. ej. ene–mar contra oct–dic).
   */
  async pnl(fromIn?: string, toIn?: string) {
    const [from, to] = this.range(fromIn, toIn);
    const days = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000) + 1;
    const prevTo = new Date(new Date(from).getTime() - 86_400_000).toISOString().slice(0, 10);
    const prevFrom = new Date(new Date(prevTo).getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);

    const rows = await this.ds.query(
      `SELECT c.id, c.name, c.code, c.kind, c.sort_order, c.account_code, p.name AS group_name,
              to_char(e.accrual_date, 'YYYY-MM') AS period, SUM(${SIGNED}) AS total
         FROM finance_entries e JOIN finance_categories c ON c.id = e.category_id
         LEFT JOIN finance_categories p ON p.id = c.parent_id
        WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2
        GROUP BY c.id, c.name, c.code, c.kind, c.sort_order, c.account_code, p.name, period`,
      [from, to],
    );
    const prev = await this.ds.query(
      `SELECT e.category_id AS id, SUM(${SIGNED}) AS total FROM finance_entries e
        WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2 GROUP BY e.category_id`,
      [prevFrom, prevTo],
    );
    const prevOf = new Map<string, number>(prev.map((r: any) => [r.id, n(r.total)]));
    const prevMeta = prev.length
      ? await this.ds.query(
          `SELECT c.id, c.name, c.code, c.kind, c.sort_order, c.account_code, p.name AS group_name
             FROM finance_categories c LEFT JOIN finance_categories p ON p.id = c.parent_id WHERE c.id = ANY($1::uuid[])`,
          [prev.map((r: any) => r.id)],
        )
      : [];

    // Meses del rango, aunque no tengan movimientos.
    const months: string[] = [];
    for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 7) <= to.slice(0, 7); d.setUTCMonth(d.getUTCMonth() + 1)) {
      months.push(d.toISOString().slice(0, 7));
    }

    type Line = { categoryId: string; name: string; code: string; group: string | null; accountCode: string | null; kind: 'income' | 'expense'; sortOrder: number; byMonth: Record<string, number>; totalMinor: number; previousMinor: number; variationPct: number | null };
    const lines = new Map<string, Line>();
    const ensure = (r: any): Line => {
      let l = lines.get(r.id);
      if (!l) {
        l = { categoryId: r.id, name: r.name, code: r.code, group: r.group_name, accountCode: r.account_code, kind: r.kind, sortOrder: r.sort_order, byMonth: {}, totalMinor: 0, previousMinor: prevOf.get(r.id) ?? 0, variationPct: null };
        lines.set(r.id, l);
      }
      return l;
    };
    for (const r of rows) {
      const l = ensure(r);
      l.byMonth[r.period] = (l.byMonth[r.period] ?? 0) + n(r.total);
      l.totalMinor += n(r.total);
    }
    for (const r of prevMeta) ensure(r);
    const variation = (now: number, before: number) => (before ? Math.round(((now - before) / Math.abs(before)) * 1000) / 10 : null);
    for (const l of lines.values()) l.variationPct = variation(l.totalMinor, l.previousMinor);

    const sorted = [...lines.values()].sort((a, b) => (a.kind === b.kind ? a.sortOrder - b.sortOrder : a.kind === 'income' ? -1 : 1));
    const sumBy = (kind: 'income' | 'expense', pick: (l: Line) => number) => sorted.filter((l) => l.kind === kind).reduce((s, l) => s + pick(l), 0);
    const monthTotals = months.map((m) => {
      const income = sumBy('income', (l) => l.byMonth[m] ?? 0);
      const expense = sumBy('expense', (l) => l.byMonth[m] ?? 0);
      return { period: m, incomeMinor: income, expenseMinor: expense, netMinor: income - expense };
    });
    const income = sumBy('income', (l) => l.totalMinor);
    const expense = sumBy('expense', (l) => l.totalMinor);
    const prevIncome = sumBy('income', (l) => l.previousMinor);
    const prevExpense = sumBy('expense', (l) => l.previousMinor);
    return {
      from,
      to,
      previous: { from: prevFrom, to: prevTo },
      months,
      lines: sorted,
      monthTotals,
      totals: {
        incomeMinor: income,
        expenseMinor: expense,
        netMinor: income - expense,
        previousIncomeMinor: prevIncome,
        previousExpenseMinor: prevExpense,
        previousNetMinor: prevIncome - prevExpense,
        incomeVariationPct: variation(income, prevIncome),
        expenseVariationPct: variation(expense, prevExpense),
        netVariationPct: variation(income - expense, prevIncome - prevExpense),
      },
    };
  }

  /** Flujo de caja: lo efectivamente pagado o cobrado, por fecha de pago. */
  async cashflow(fromIn?: string, toIn?: string) {
    const [from, to] = this.range(fromIn, toIn);
    const rows = await this.ds.query(
      `SELECT to_char(e.paid_date, 'YYYY-MM') AS period, COALESCE(SUM(${INCOME}),0) AS cash_in, COALESCE(SUM(${EXPENSE}),0) AS cash_out
       FROM finance_entries e WHERE e.status = 'posted' AND e.paid_date BETWEEN $1 AND $2
       GROUP BY 1 ORDER BY 1`,
      [from, to],
    );
    let balance = 0;
    return rows.map((r: any) => {
      const net = n(r.cash_in) - n(r.cash_out);
      balance += net;
      return { period: r.period, inMinor: n(r.cash_in), outMinor: n(r.cash_out), netMinor: net, cumulativeMinor: balance };
    });
  }
}
