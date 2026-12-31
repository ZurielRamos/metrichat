import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PlatformPermissionGuard, RequirePlatformPermission } from '../auth/platform-permission.guard';
import { AuditService } from '../audit/audit.service';
import { Actor, FinanceCatalogService } from './finance-catalog.service';
import { FinanceLedgerService } from './finance-ledger.service';
import type { EntryFilters } from './finance-ledger.service';
import { csvCell, toMajor } from './finance-money';
import { FinanceRecurringService } from './finance-recurring.service';
import { FinanceReportsService } from './finance-reports.service';
import { FinancePaymentsService } from './finance-payments.service';
import { FinanceUnitEconomicsService } from './finance-unit-economics.service';
import { FinanceAccountingService } from './finance-accounting.service';

const actorOf = (req: any): Actor => ({ id: req.user.id, email: req.user.email });
const body = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

/** Contabilidad de la plataforma. Leer: `finance.read`. Registrar: `finance.write`. Cerrar períodos: `finance.close`. */
@Controller('admin/finance')
@UseGuards(JwtAuthGuard, PlatformPermissionGuard)
export class FinanceController {
  constructor(
    private readonly catalog: FinanceCatalogService,
    private readonly ledger: FinanceLedgerService,
    private readonly recurring: FinanceRecurringService,
    private readonly reports: FinanceReportsService,
    private readonly payments: FinancePaymentsService,
    private readonly unitEconomics: FinanceUnitEconomicsService,
    private readonly accounting: FinanceAccountingService,
    private readonly audit: AuditService,
  ) {}

  // ── Movimientos ─────────────────────────────────────────

  @Get('entries')
  @RequirePlatformPermission('finance.read')
  listEntries(@Query() q: EntryFilters) {
    return this.ledger.list(q);
  }

  @Get('entries/export.csv')
  @RequirePlatformPermission('finance.read')
  async exportEntries(@Query() q: EntryFilters, @Req() req: any, @Res() res: Response) {
    const [rows, categories, vendors] = await Promise.all([this.ledger.listAll(q), this.catalog.listCategories(), this.catalog.listVendors()]);
    const cat = new Map(categories.map((c) => [c.id, c]));
    const ven = new Map(vendors.map((v) => [v.id, v]));
    const header = [
      'Número', 'Tipo', 'Estado', 'Fecha devengo', 'Fecha pago', 'Categoría', 'Código categoría', 'Proveedor/Cliente', 'Documento tercero',
      'Moneda', 'Monto', 'Impuesto', 'Retención', 'Comisión', 'Tasa a COP', 'Fuente tasa', 'Monto COP', 'Tipo documento', 'Número documento',
      'Origen', 'Referencia externa', 'Anula a', 'Anulado por', 'Descripción',
    ];
    const number = new Map(rows.map((r) => [r.id, r.entryNumber]));
    const lines = rows.map((e) => {
      const v = e.vendorId ? ven.get(e.vendorId) : undefined;
      const c = cat.get(e.categoryId);
      const m = (x: number | null) => (x == null ? '' : toMajor(x, e.currency));
      return [
        e.entryNumber, e.kind === 'income' ? 'Ingreso' : 'Egreso', e.status, e.accrualDate, e.paidDate ?? '', c?.name ?? '', c?.code ?? '',
        v?.name ?? '', v?.taxId ? `${v.taxIdType ?? ''} ${v.taxId}`.trim() : '', e.currency, m(e.amountMinor), m(e.taxAmountMinor),
        m(e.withholdingMinor), m(e.feeAmountMinor), e.fxRate, e.fxSource, toMajor(e.reversesEntryId ? -e.amountBaseMinor : e.amountBaseMinor, 'COP'),
        e.documentType ?? '', e.documentNumber ?? '', e.source, e.externalRef ?? '',
        e.reversesEntryId ? (number.get(e.reversesEntryId) ?? e.reversesEntryId) : '',
        e.reversedByEntryId ? (number.get(e.reversedByEntryId) ?? e.reversedByEntryId) : '', e.description ?? '',
      ].map(csvCell).join(',');
    });
    await this.audit.log({ adminUserId: req.user.id, adminEmail: req.user.email, action: 'finance.export', targetType: 'finance_entry', metadata: { rows: rows.length, filters: q } });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="movimientos-${q.from ?? 'inicio'}-${q.to ?? 'hoy'}.csv"`);
    // BOM para que Excel reconozca UTF-8 (tildes y ñ).
    res.send('\uFEFF' + [header.map(csvCell).join(','), ...lines].join('\r\n'));
  }

  @Get('entries/:id')
  @RequirePlatformPermission('finance.read')
  getEntry(@Param('id', ParseUUIDPipe) id: string) {
    return this.ledger.get(id);
  }

  @Post('entries')
  @RequirePlatformPermission('finance.write')
  createEntry(@Body() b: unknown, @Req() req: any) {
    return this.ledger.create(body(b), actorOf(req));
  }

  @Post('entries/:id/post')
  @RequirePlatformPermission('finance.write')
  postEntry(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.ledger.post(id, body(b), actorOf(req));
  }

  @Post('entries/:id/cancel')
  @RequirePlatformPermission('finance.write')
  cancelEntry(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.ledger.cancel(id, body(b), actorOf(req));
  }

  @Post('entries/:id/reverse')
  @RequirePlatformPermission('finance.write')
  reverseEntry(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.ledger.reverse(id, body(b), actorOf(req));
  }

  @Patch('entries/:id')
  @RequirePlatformPermission('finance.write')
  annotateEntry(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.ledger.annotate(id, body(b), actorOf(req));
  }

  @Post('entries/:id/document')
  @RequirePlatformPermission('finance.write')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  attach(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File, @Req() req: any) {
    return this.ledger.attach(id, file, actorOf(req));
  }

  @Get('entries/:id/document')
  @RequirePlatformPermission('finance.read')
  async document(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const doc = await this.ledger.document(id);
    res.setHeader('Content-Type', doc.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${doc.name.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(doc.data);
  }

  // ── Catálogos ───────────────────────────────────────────

  @Get('categories')
  @RequirePlatformPermission('finance.read')
  categories() {
    return this.catalog.listCategories();
  }

  @Post('categories')
  @RequirePlatformPermission('finance.write')
  createCategory(@Body() b: unknown, @Req() req: any) {
    return this.catalog.createCategory(body(b), actorOf(req));
  }

  @Patch('categories/:id')
  @RequirePlatformPermission('finance.write')
  updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.catalog.updateCategory(id, body(b), actorOf(req));
  }

  @Get('vendors')
  @RequirePlatformPermission('finance.read')
  vendors() {
    return this.catalog.listVendors();
  }

  @Post('vendors')
  @RequirePlatformPermission('finance.write')
  createVendor(@Body() b: unknown, @Req() req: any) {
    return this.catalog.createVendor(body(b), actorOf(req));
  }

  @Patch('vendors/:id')
  @RequirePlatformPermission('finance.write')
  updateVendor(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.catalog.updateVendor(id, body(b), actorOf(req));
  }

  // ── Recurrentes ─────────────────────────────────────────

  @Get('recurring')
  @RequirePlatformPermission('finance.read')
  recurringList() {
    return this.recurring.list();
  }

  @Post('recurring')
  @RequirePlatformPermission('finance.write')
  createRecurring(@Body() b: unknown, @Req() req: any) {
    return this.recurring.create(body(b), actorOf(req));
  }

  @Patch('recurring/:id')
  @RequirePlatformPermission('finance.write')
  updateRecurring(@Param('id', ParseUUIDPipe) id: string, @Body() b: unknown, @Req() req: any) {
    return this.recurring.update(id, body(b), actorOf(req));
  }

  @Post('recurring/run')
  @RequirePlatformPermission('finance.write')
  runRecurring() {
    return this.recurring.runDue();
  }

  // ── Períodos ────────────────────────────────────────────

  @Get('periods')
  @RequirePlatformPermission('finance.read')
  periods() {
    return this.ledger.listPeriods();
  }

  @Post('periods/:period/close')
  @RequirePlatformPermission('finance.close')
  closePeriod(@Param('period') period: string, @Body() b: unknown, @Req() req: any) {
    return this.ledger.closePeriod(period, body(b), actorOf(req));
  }

  @Post('periods/:period/reopen')
  @RequirePlatformPermission('finance.close')
  reopenPeriod(@Param('period') period: string, @Body() b: unknown, @Req() req: any) {
    return this.ledger.reopenPeriod(period, body(b), actorOf(req));
  }

  // ── Exportación contable ────────────────────────────────

  @Get('accounting/settings')
  @RequirePlatformPermission('finance.read')
  accountingSettings() {
    return this.accounting.getSettings();
  }

  /** Cuentas del PUC para la exportación. Las define el contador: solo el owner de plataforma. */
  @Patch('accounting/settings')
  @RequirePlatformPermission('finance.close')
  saveAccountingSettings(@Body() b: unknown, @Req() req: any) {
    return this.accounting.saveSettings(body(b), actorOf(req));
  }

  @Get('accounting/preview')
  @RequirePlatformPermission('finance.read')
  accountingPreview(@Query('from') from: string, @Query('to') to: string) {
    return this.accounting.preview(from, to);
  }

  /** Genera el Excel contable y deja registro de la exportación (por eso es POST). */
  @Post('accounting/export')
  @RequirePlatformPermission('finance.read')
  async accountingExport(@Body() b: unknown, @Req() req: any, @Res() res: Response) {
    const { from, to } = body(b);
    const out = await this.accounting.export(String(from ?? ''), String(to ?? ''), actorOf(req));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.buffer);
  }

  @Get('accounting/exports')
  @RequirePlatformPermission('finance.read')
  accountingExports() {
    return this.accounting.listExports();
  }

  // ── Pasarelas y conciliación ────────────────────────────

  /** Pasarelas, ventas pagadas sin registrar y diferencias de monto. */
  @Get('reconcile')
  @RequirePlatformPermission('finance.read')
  reconcileStatus() {
    return this.payments.status();
  }

  /** Registra en el libro las ventas pagadas que falten (incluido el historial). Hasta 500 por llamada. */
  @Post('reconcile')
  @RequirePlatformPermission('finance.write')
  async reconcile(@Body() b: unknown, @Req() req: any) {
    const limit = Math.min(Math.max(Number(body(b).limit) || 200, 1), 500);
    const result = await this.payments.reconcile(limit);
    await this.audit.log({ adminUserId: req.user.id, adminEmail: req.user.email, action: 'finance.reconcile', targetType: 'finance_entry', metadata: { limit, recorded: result.recorded, failed: result.failed.length } });
    return result;
  }

  // ── Reportes ────────────────────────────────────────────

  @Get('reports/summary')
  @RequirePlatformPermission('finance.read')
  summary(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.summary(from, to);
  }

  @Get('reports/by-category')
  @RequirePlatformPermission('finance.read')
  byCategory(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.byCategory(from, to);
  }

  @Get('reports/by-vendor')
  @RequirePlatformPermission('finance.read')
  byVendor(@Query('from') from?: string, @Query('to') to?: string, @Query('kind') kind?: 'income' | 'expense') {
    return this.reports.byVendor(from, to, kind);
  }

  @Get('reports/by-tenant')
  @RequirePlatformPermission('finance.read')
  byTenant(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.byTenant(from, to);
  }

  /** Margen por cuenta y por plan: ingresos frente al costo real de IA y los costos atribuidos. */
  @Get('reports/unit-economics')
  @RequirePlatformPermission('finance.read')
  unitEconomicsReport(@Query('from') from?: string, @Query('to') to?: string) {
    return this.unitEconomics.report(from, to);
  }

  /** Estado de resultados mes a mes por categoría, comparado con el período anterior. */
  @Get('reports/pnl')
  @RequirePlatformPermission('finance.read')
  pnl(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.pnl(from, to);
  }

  @Get('reports/cashflow')
  @RequirePlatformPermission('finance.read')
  cashflow(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.cashflow(from, to);
  }
}
