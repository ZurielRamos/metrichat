import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as XLSX from 'xlsx';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../subscriptions/settings.service';
import { Actor, accountCode, text } from './finance-catalog.service';
import { AccountingSettings, DEFAULT_ACCOUNTING_SETTINGS, JournalEntryInput, buildJournal } from './finance-journal';
import { isIsoDate, periodOf, toMajor } from './finance-money';
import { FinanceReportsService } from './finance-reports.service';
import { FinanceCategory, FinanceEntry, FinanceExport } from './entities/finance.entity';

const SETTINGS_KEY = 'finance.accounting';
const MAX_ENTRIES = 50_000;
const pesos = (minor: number) => toMajor(minor, 'COP');

/**
 * Exportación para el contador: libro diario de partida doble en Excel con las cuentas del PUC que él
 * define, más terceros, movimientos y estado de resultados. Cada exportación queda registrada con una
 * huella del contenido para saber si un mes ya entregado cambió después.
 */
@Injectable()
export class FinanceAccountingService {
  constructor(
    @InjectRepository(FinanceExport) private readonly exports: Repository<FinanceExport>,
    @InjectRepository(FinanceCategory) private readonly categories: Repository<FinanceCategory>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly settings: SettingsService,
    private readonly reports: FinanceReportsService,
    private readonly audit: AuditService,
  ) {}

  // ── Configuración ───────────────────────────────────────

  async getSettings(): Promise<AccountingSettings> {
    const saved = await this.settings.get<Partial<AccountingSettings>>(SETTINGS_KEY, {});
    return { ...DEFAULT_ACCOUNTING_SETTINGS, ...saved, counterpartByProvider: { ...(saved.counterpartByProvider ?? {}) } };
  }

  async saveSettings(input: Record<string, unknown>, actor: Actor): Promise<AccountingSettings> {
    const voucherType = text(input.voucherType, 'El tipo de comprobante', 10, false) ?? DEFAULT_ACCOUNTING_SETTINGS.voucherType;
    const byProvider: Record<string, string> = {};
    const raw = input.counterpartByProvider && typeof input.counterpartByProvider === 'object' ? (input.counterpartByProvider as Record<string, unknown>) : {};
    for (const [provider, code] of Object.entries(raw)) {
      if (!/^[a-z_]{2,30}$/.test(provider)) throw new BadRequestException('Pasarela inválida');
      const c = accountCode(code, `La cuenta de ${provider}`);
      if (c) byProvider[provider] = c;
    }
    const value: AccountingSettings = {
      voucherType,
      costCenter: text(input.costCenter, 'El centro de costo', 20, false) ?? '',
      counterpartDefault: accountCode(input.counterpartDefault, 'La cuenta de banco') ?? '',
      counterpartByProvider: byProvider,
      vatGenerated: accountCode(input.vatGenerated, 'La cuenta de IVA generado') ?? '',
      vatDeductible: accountCode(input.vatDeductible, 'La cuenta de IVA descontable') ?? '',
      withholdingPayable: accountCode(input.withholdingPayable, 'La cuenta de retenciones por pagar') ?? '',
      withholdingReceivable: accountCode(input.withholdingReceivable, 'La cuenta de retenciones a favor') ?? '',
    };
    await this.settings.set(SETTINGS_KEY, value);
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'finance.accounting.settings', targetType: 'finance_settings', metadata: value as unknown as Record<string, unknown> });
    return value;
  }

  // ── Diario ──────────────────────────────────────────────

  private async journal(from: string, to: string) {
    if (!isIsoDate(from) || !isIsoDate(to)) throw new BadRequestException('Indica el rango de fechas (AAAA-MM-DD)');
    if (from > to) throw new BadRequestException('La fecha "desde" es posterior a "hasta"');
    const [settings, cats, rows] = await Promise.all([
      this.getSettings(),
      this.categories.find(),
      this.ds.query(
        `SELECT e.*, v.name AS vendor_name, v.tax_id_type, v.tax_id, t.name AS tenant_name
           FROM finance_entries e
           LEFT JOIN finance_vendors v ON v.id = e.vendor_id
           LEFT JOIN tenants t ON t.id = e.tenant_id
          WHERE e.status = 'posted' AND e.accrual_date BETWEEN $1 AND $2
          ORDER BY e.accrual_date, e.entry_number
          LIMIT ${MAX_ENTRIES + 1}`,
        [from, to],
      ),
    ]);
    if (rows.length > MAX_ENTRIES) throw new BadRequestException(`El rango tiene más de ${MAX_ENTRIES} movimientos: exporta por meses`);
    const entries: JournalEntryInput[] = rows.map((r: any) => ({
      id: r.id,
      entryNumber: r.entry_number,
      kind: r.kind,
      categoryId: r.category_id,
      accrualDate: typeof r.accrual_date === 'string' ? r.accrual_date : new Date(r.accrual_date).toISOString().slice(0, 10),
      currency: r.currency,
      fxRate: Number(r.fx_rate),
      amountBaseMinor: Number(r.amount_base_minor),
      taxAmountMinor: r.tax_amount_minor == null ? null : Number(r.tax_amount_minor),
      withholdingMinor: r.withholding_minor == null ? null : Number(r.withholding_minor),
      source: r.source,
      externalProvider: r.external_provider,
      reversesEntryId: r.reverses_entry_id,
      description: r.description,
      vendor: r.vendor_id ? { name: r.vendor_name, taxIdType: r.tax_id_type, taxId: r.tax_id } : null,
      tenantName: r.tenant_name,
    }));
    const catMap = new Map(cats.map((c) => [c.id, { name: c.name, accountCode: c.accountCode }]));
    return { settings, entries, rows, ...buildJournal(entries, catMap, settings) };
  }

  private async closedState(from: string, to: string) {
    const [{ open }] = await this.ds.query(
      `SELECT COUNT(*)::int AS open FROM generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), interval '1 month') m
        WHERE NOT EXISTS (SELECT 1 FROM finance_period_closes c WHERE c.period = to_char(m, 'YYYY-MM') AND c.reopened_at IS NULL)`,
      [from, to],
    );
    return open === 0;
  }

  /** Lo que tendría la exportación, sin generarla: totales, validaciones y si cambió desde la última. */
  async preview(from: string, to: string) {
    const j = await this.journal(from, to);
    const last = await this.exports.findOne({ where: { fromDate: from, toDate: to }, order: { createdAt: 'DESC' } });
    return {
      from,
      to,
      entries: j.entries.length,
      lines: j.lines.length,
      totalDebitMinor: j.totalDebit,
      totalCreditMinor: j.totalCredit,
      balanced: j.balanced,
      issues: j.issues,
      canExport: j.entries.length > 0 && j.balanced && !j.issues.some((i) => i.level === 'error'),
      allClosed: await this.closedState(from, to),
      lastExport: last ? { id: last.id, createdAt: last.createdAt, changedSince: last.fingerprint !== j.fingerprint } : null,
    };
  }

  /** Genera el Excel y registra la exportación. Rechaza si hay errores de cuentas o el diario no cuadra. */
  async export(from: string, to: string, actor: Actor): Promise<{ buffer: Buffer; filename: string; record: FinanceExport }> {
    const j = await this.journal(from, to);
    if (!j.entries.length) throw new ConflictException('No hay movimientos confirmados en el rango');
    const errors = j.issues.filter((i) => i.level === 'error');
    if (errors.length) throw new ConflictException(`Completa las cuentas antes de exportar: ${errors.map((e) => e.message).join('; ')}`);
    if (!j.balanced) throw new ConflictException('El diario no cuadra (débitos distintos de créditos)');

    const pnl = await this.reports.pnl(from, to);
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        j.lines.map((l) => ({
          'Tipo de comprobante': l.voucherType,
          'Número de comprobante': l.voucherNumber,
          Fecha: l.date,
          'Cuenta contable': l.account,
          'Tipo de identificación': l.thirdPartyIdType,
          'Identificación del tercero': l.thirdPartyId,
          'Nombre del tercero': l.thirdPartyName,
          Descripción: l.description,
          'Centro de costo': l.costCenter,
          Débito: pesos(l.debitMinor),
          Crédito: pesos(l.creditMinor),
        })),
      ),
      'Comprobantes',
    );

    const parties = new Map<string, { 'Tipo de identificación': string; Identificación: string; Nombre: string }>();
    for (const l of j.lines) {
      const key = l.thirdPartyId || l.thirdPartyName;
      if (key && !parties.has(key)) parties.set(key, { 'Tipo de identificación': l.thirdPartyIdType, Identificación: l.thirdPartyId, Nombre: l.thirdPartyName });
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...parties.values()]), 'Terceros');

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        j.rows.map((r: any, i: number) => ({
          Número: r.entry_number,
          Tipo: r.kind === 'income' ? 'Ingreso' : 'Egreso',
          'Fecha devengo': j.entries[i].accrualDate,
          Moneda: r.currency,
          'Monto original': toMajor(Number(r.amount_minor), r.currency),
          'Tasa a COP': Number(r.fx_rate),
          'Monto COP': pesos(r.reverses_entry_id ? -Number(r.amount_base_minor) : Number(r.amount_base_minor)),
          Origen: r.source,
          'Referencia externa': r.external_ref ?? '',
          'Tipo documento': r.document_type ?? '',
          'Número documento': r.document_number ?? '',
          Descripción: r.description ?? '',
        })),
      ),
      'Movimientos',
    );

    const pnlRows: Record<string, string | number>[] = pnl.lines.map((l) => ({
      Tipo: l.kind === 'income' ? 'Ingreso' : 'Egreso',
      Grupo: l.group ?? '',
      Categoría: l.name,
      Cuenta: l.accountCode ?? '',
      ...Object.fromEntries(pnl.months.map((m) => [m, pesos(l.byMonth[m] ?? 0)])),
      Total: pesos(l.totalMinor),
      'Período anterior': pesos(l.previousMinor),
    }));
    pnlRows.push({ Tipo: '', Grupo: '', Categoría: 'Resultado neto', Cuenta: '', ...Object.fromEntries(pnl.monthTotals.map((m) => [m.period, pesos(m.netMinor)])), Total: pesos(pnl.totals.netMinor), 'Período anterior': pesos(pnl.totals.previousNetMinor) });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pnlRows), 'Estado de resultados');

    if (j.issues.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(j.issues.map((i) => ({ Nivel: i.level === 'error' ? 'Error' : 'Advertencia', Detalle: i.message, Movimientos: i.count }))), 'Advertencias');
    }

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const record = await this.exports.save(
      this.exports.create({
        fromDate: from,
        toDate: to,
        format: 'xlsx',
        entriesCount: j.entries.length,
        linesCount: j.lines.length,
        totalDebitMinor: j.totalDebit,
        fingerprint: j.fingerprint,
        allClosed: await this.closedState(from, to),
        createdBy: actor.id,
      }),
    );
    await this.audit.log({
      adminUserId: actor.id,
      adminEmail: actor.email,
      action: 'finance.accounting.export',
      targetType: 'finance_export',
      targetId: record.id,
      targetLabel: `${from} a ${to}`,
      metadata: { entries: j.entries.length, lines: j.lines.length, totalDebitMinor: j.totalDebit },
    });
    const filename = from.slice(0, 7) === to.slice(0, 7) ? `contabilidad-${periodOf(from)}.xlsx` : `contabilidad-${from}-a-${to}.xlsx`;
    return { buffer, filename, record };
  }

  listExports() {
    return this.exports.find({ order: { createdAt: 'DESC' }, take: 50 });
  }
}
