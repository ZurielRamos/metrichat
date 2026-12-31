import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { Actor, FinanceCatalogService, text } from './finance-catalog.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { BASE_CURRENCY, FREQUENCY_MONTHS, Frequency, isCurrencyCode, isIsoDate, nextRunDate, toMajor, toMinor, todayBogota } from './finance-money';
import { FinanceKind, FinanceRecurringRule } from './entities/finance.entity';

/** Tope de movimientos atrasados que se generan por regla en una ejecución (evita avalanchas). */
const MAX_CATCH_UP = 24;

/**
 * Gastos e ingresos recurrentes (hosting, SaaS, nómina...). Un proceso diario genera los movimientos
 * que tocan. Cada ejecución es idempotente: la referencia `regla:fecha` impide duplicados.
 */
@Injectable()
export class FinanceRecurringService {
  private readonly logger = new Logger(FinanceRecurringService.name);
  private running = false;

  constructor(
    @InjectRepository(FinanceRecurringRule) private readonly rules: Repository<FinanceRecurringRule>,
    private readonly catalog: FinanceCatalogService,
    private readonly ledger: FinanceLedgerService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.rules.find({ order: { isActive: 'DESC', nextRunDate: 'ASC' } });
  }

  async create(input: Record<string, unknown>, actor: Actor) {
    const fields = await this.fields(input);
    const row = await this.rules.save(this.rules.create({ ...fields, createdBy: actor.id }));
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'finance.recurring.create', targetType: 'finance_recurring', targetId: row.id, targetLabel: row.name });
    return row;
  }

  async update(id: string, input: Record<string, unknown>, actor: Actor) {
    const row = await this.rules.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Regla no encontrada');
    const merged = {
      ...row,
      amount: toMajor(row.amountMinor, row.currency),
      startDate: row.nextRunDate,
      ...input,
    };
    Object.assign(row, await this.fields(merged));
    if (input.isActive !== undefined) row.isActive = !!input.isActive;
    const saved = await this.rules.save(row);
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'finance.recurring.update', targetType: 'finance_recurring', targetId: id, targetLabel: row.name });
    return saved;
  }

  private async fields(input: Record<string, unknown>) {
    const kind = input.kind as FinanceKind;
    if (kind !== 'income' && kind !== 'expense') throw new BadRequestException('El tipo debe ser ingreso o egreso');
    const category = await this.catalog.requireCategory(input.categoryId, kind);
    const vendor = await this.catalog.requireVendor(input.vendorId);
    const currency = String(input.currency ?? BASE_CURRENCY).toUpperCase();
    if (!isCurrencyCode(currency)) throw new BadRequestException('Moneda inválida');
    const frequency = input.frequency as Frequency;
    if (!(frequency in FREQUENCY_MONTHS)) throw new BadRequestException('Frecuencia inválida (mensual, trimestral o anual)');
    const startDate = input.startDate ?? input.nextRunDate;
    if (!isIsoDate(startDate)) throw new BadRequestException('La fecha de inicio es inválida');
    const endDate = input.endDate ? String(input.endDate) : null;
    if (endDate && (!isIsoDate(endDate) || endDate < startDate)) throw new BadRequestException('La fecha de fin es inválida');
    let amountMinor: number;
    try {
      amountMinor = toMinor(input.amount, currency);
    } catch (err) {
      throw new BadRequestException(`El monto: ${(err as Error).message.toLowerCase()}`);
    }
    return {
      name: text(input.name, 'El nombre', 160)!,
      kind,
      categoryId: category.id,
      vendorId: vendor?.id ?? null,
      tenantId: null,
      currency,
      amountMinor,
      frequency,
      dayOfMonth: Number(startDate.slice(8, 10)),
      nextRunDate: startDate,
      endDate,
      autoPost: input.autoPost === true,
    };
  }

  /** Genera los movimientos vencidos de todas las reglas activas. */
  @Cron('0 30 6 * * *', { name: 'finance-recurring', timeZone: 'America/Bogota' })
  async runDue(today: string = todayBogota()) {
    if (this.running) return { generated: 0 };
    this.running = true;
    let generated = 0;
    try {
      const due = await this.rules.find({ where: { isActive: true, nextRunDate: LessThanOrEqual(today) } });
      for (const rule of due) {
        let runs = 0;
        while (rule.nextRunDate <= today && runs < MAX_CATCH_UP) {
          if (rule.endDate && rule.nextRunDate > rule.endDate) {
            rule.isActive = false;
            break;
          }
          try {
            await this.ledger.create(
              {
                kind: rule.kind,
                categoryId: rule.categoryId,
                vendorId: rule.vendorId,
                currency: rule.currency,
                amount: toMajor(rule.amountMinor, rule.currency),
                accrualDate: rule.nextRunDate,
                status: rule.autoPost ? 'posted' : 'pending',
                description: rule.name,
              },
              null,
              { source: 'recurring', externalProvider: 'recurring', externalRef: `${rule.id}:${rule.nextRunDate}`, recurringRuleId: rule.id },
            );
            generated++;
          } catch (err) {
            // Período cerrado, categoría desactivada o sin tasa: se deja la regla donde está para reintentar.
            this.logger.warn(`Recurrente "${rule.name}" (${rule.nextRunDate}) no se generó: ${(err as Error).message}`);
            break;
          }
          rule.nextRunDate = nextRunDate(rule.nextRunDate, rule.frequency, rule.dayOfMonth);
          runs++;
        }
        await this.rules.save(rule);
      }
    } finally {
      this.running = false;
    }
    return { generated };
  }
}
