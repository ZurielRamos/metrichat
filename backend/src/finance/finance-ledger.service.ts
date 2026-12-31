import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { MediaStorageService } from '../media/media-storage.service';
import { Tenant } from '../tenants/tenant.entity';
import { Actor, FinanceCatalogService, text } from './finance-catalog.service';
import { financeDbError } from './finance-db';
import { DOCUMENT_TYPES } from './finance-defaults';
import { FinanceFxService } from './finance-fx.service';
import { BASE_CURRENCY, baseMinorOf, isCurrencyCode, isIsoDate, isPeriod, periodOf, toMinor, todayBogota } from './finance-money';
import { EntrySource, EntryStatus, FinanceEntry, FinanceKind, FinancePeriodClose } from './entities/finance.entity';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const DOCUMENT_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/xml', 'text/xml']);

/** Origen automático de un movimiento (pagos, recurrentes). Garantiza que no se duplique. */
export interface EntryOrigin {
  source: EntrySource;
  externalProvider?: string | null;
  externalRef?: string | null;
  recurringRuleId?: string | null;
}

export interface EntryFilters {
  from?: string;
  to?: string;
  kind?: string;
  status?: string;
  categoryId?: string;
  vendorId?: string;
  tenantId?: string;
  source?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

/**
 * Libro de movimientos: único punto de escritura de `finance_entries`. Todas las operaciones validan,
 * respetan los períodos cerrados y quedan en la auditoría de plataforma. La base de datos refuerza
 * la inmutabilidad (ver `finance-db.ts`).
 */
@Injectable()
export class FinanceLedgerService {
  constructor(
    @InjectRepository(FinanceEntry) private readonly entries: Repository<FinanceEntry>,
    @InjectRepository(FinancePeriodClose) private readonly closes: Repository<FinancePeriodClose>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly catalog: FinanceCatalogService,
    private readonly fx: FinanceFxService,
    private readonly audit: AuditService,
    private readonly storage: MediaStorageService,
  ) {}

  // ── Lectura ─────────────────────────────────────────────

  async list(f: EntryFilters) {
    const qb = this.entries.createQueryBuilder('e');
    this.applyFilters(qb, f);
    const limit = Math.min(Math.max(Number(f.limit) || 50, 1), 200);
    const offset = Math.max(Number(f.offset) || 0, 0);
    const [data, total] = await qb
      .orderBy('e.accrualDate', 'DESC')
      .addOrderBy('e.createdAt', 'DESC')
      .take(limit)
      .skip(offset)
      .getManyAndCount();
    return { data, total };
  }

  /** Todos los movimientos del filtro (para exportar), con un tope de seguridad. */
  async listAll(f: EntryFilters, max = 50_000) {
    const qb = this.entries.createQueryBuilder('e');
    this.applyFilters(qb, f);
    return qb.orderBy('e.accrualDate', 'ASC').addOrderBy('e.entryNumber', 'ASC').take(max).getMany();
  }

  applyFilters(qb: ReturnType<Repository<FinanceEntry>['createQueryBuilder']>, f: EntryFilters) {
    if (f.from) {
      if (!isIsoDate(f.from)) throw new BadRequestException('Fecha "desde" inválida');
      qb.andWhere('e.accrualDate >= :from', { from: f.from });
    }
    if (f.to) {
      if (!isIsoDate(f.to)) throw new BadRequestException('Fecha "hasta" inválida');
      qb.andWhere('e.accrualDate <= :to', { to: f.to });
    }
    if (f.kind) qb.andWhere('e.kind = :kind', { kind: f.kind });
    if (f.status) qb.andWhere('e.status = :status', { status: f.status });
    if (f.source) qb.andWhere('e.source = :source', { source: f.source });
    for (const key of ['categoryId', 'vendorId', 'tenantId'] as const) {
      const v = f[key];
      if (!v) continue;
      if (!UUID_RE.test(v)) throw new BadRequestException(`${key} inválido`);
      qb.andWhere(`e.${key} = :${key}`, { [key]: v });
    }
    if (f.q) {
      const q = `%${String(f.q).slice(0, 100).replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      qb.andWhere('(e.entryNumber ILIKE :q OR e.description ILIKE :q OR e.documentNumber ILIKE :q)', { q });
    }
  }

  async get(id: string) {
    const e = await this.entries.findOne({ where: { id } });
    if (!e) throw new NotFoundException('Movimiento no encontrado');
    return e;
  }

  // ── Registro ────────────────────────────────────────────

  /**
   * Registra un movimiento. Con `origin.externalRef`, es idempotente: si ya existe, devuelve el
   * existente sin crear otro (webhooks reintentados, recurrentes ejecutados dos veces).
   */
  async create(input: Record<string, unknown>, actor: Actor | null, origin: EntryOrigin = { source: 'manual' }, manager?: EntityManager) {
    return (await this.createIfAbsent(input, actor, origin, manager)).entry;
  }

  /** Igual que `create`, pero indica si el movimiento se creó ahora o ya existía (origen automático repetido). */
  async createIfAbsent(
    input: Record<string, unknown>,
    actor: Actor | null,
    origin: EntryOrigin = { source: 'manual' },
    manager?: EntityManager,
  ): Promise<{ entry: FinanceEntry; created: boolean }> {
    const findExisting = () =>
      origin.externalRef
        ? (manager ?? this.dataSource.manager).getRepository(FinanceEntry).findOne({
            where: { source: origin.source, externalProvider: origin.externalProvider ?? undefined, externalRef: origin.externalRef },
          })
        : Promise.resolve(null);
    const existing = await findExisting();
    if (existing) return { entry: existing, created: false };
    try {
      return { entry: await this.insert(input, actor, origin, manager), created: true };
    } catch (err) {
      // Dos avisos simultáneos del mismo pago: el segundo choca con el índice único y devuelve el primero.
      const code = (err as { driverError?: { code?: string } })?.driverError?.code;
      if (code === '23505' && origin.externalRef) {
        const winner = await findExisting();
        if (winner) return { entry: winner, created: false };
      }
      throw err;
    }
  }

  private async insert(input: Record<string, unknown>, actor: Actor | null, origin: EntryOrigin, manager?: EntityManager) {

    const kind = input.kind as FinanceKind;
    if (kind !== 'income' && kind !== 'expense') throw new BadRequestException('El tipo debe ser ingreso o egreso');
    const category = await this.catalog.requireCategory(input.categoryId, kind);
    const vendor = await this.catalog.requireVendor(input.vendorId);
    const tenantId = await this.optionalTenant(input.tenantId);

    const status: EntryStatus = input.status === 'pending' ? 'pending' : 'posted';
    const accrualDate = this.date(input.accrualDate ?? todayBogota(), 'La fecha del movimiento');
    const paidDate = input.paidDate ? this.date(input.paidDate, 'La fecha de pago') : status === 'posted' ? accrualDate : null;
    if (status === 'pending' && input.paidDate) throw new BadRequestException('Un movimiento pendiente no tiene fecha de pago');
    await this.assertPeriodOpen(accrualDate);

    const currency = String(input.currency ?? BASE_CURRENCY).toUpperCase();
    if (!isCurrencyCode(currency)) throw new BadRequestException('Moneda inválida (código ISO de 3 letras)');
    const amountMinor = this.money(input.amount, currency, 'El monto');
    const taxAmountMinor = this.optionalMoney(input.taxAmount, currency, 'El impuesto');
    const withholdingMinor = this.optionalMoney(input.withholdingAmount, currency, 'La retención');
    const feeAmountMinor = this.optionalMoney(input.feeAmount, currency, 'La comisión');

    const fx = await this.resolveRate(currency, accrualDate, input.fxRate);
    const documentType = input.documentType ? String(input.documentType) : null;
    if (documentType && !(DOCUMENT_TYPES as readonly string[]).includes(documentType)) throw new BadRequestException('Tipo de documento inválido');

    const run = async (m: EntityManager) => {
      const [{ n }] = await m.query(`SELECT nextval('finance_entry_seq')::int AS n`);
      const row = m.getRepository(FinanceEntry).create({
        entryNumber: `MOV-${accrualDate.slice(0, 4)}-${String(n).padStart(6, '0')}`,
        kind,
        categoryId: category.id,
        vendorId: vendor?.id ?? null,
        tenantId,
        status,
        accrualDate,
        paidDate,
        currency,
        amountMinor,
        taxAmountMinor,
        withholdingMinor,
        feeAmountMinor,
        fxRate: fx.rate,
        fxSource: fx.source,
        fxDate: fx.date,
        amountBaseMinor: baseMinorOf(amountMinor, currency, fx.rate),
        source: origin.source,
        externalProvider: origin.externalProvider ?? null,
        externalRef: origin.externalRef ?? null,
        recurringRuleId: origin.recurringRuleId ?? null,
        documentType,
        documentNumber: text(input.documentNumber, 'El número de documento', 60, false),
        description: text(input.description, 'La descripción', 1000, false),
        metadata: input.metadata && typeof input.metadata === 'object' ? (input.metadata as Record<string, unknown>) : null,
        createdBy: actor?.id ?? null,
      });
      return m.getRepository(FinanceEntry).save(row);
    };

    const saved = await this.wrap(() => (manager ? run(manager) : this.dataSource.transaction(run)));
    await this.log(actor, 'finance.entry.create', saved, { kind, status, amountBaseMinor: saved.amountBaseMinor, source: origin.source });
    return saved;
  }

  /** Pendiente → confirmado (se pagó o se cobró). */
  async post(id: string, input: Record<string, unknown>, actor: Actor) {
    const entry = await this.get(id);
    if (entry.status !== 'pending') throw new ConflictException('Solo se confirman movimientos pendientes');
    await this.assertPeriodOpen(entry.accrualDate);
    entry.status = 'posted';
    entry.paidDate = this.date(input.paidDate ?? todayBogota(), 'La fecha de pago');
    const saved = await this.wrap(() => this.entries.save(entry));
    await this.log(actor, 'finance.entry.post', saved, { paidDate: saved.paidDate });
    return saved;
  }

  /** Pendiente → cancelado (no se va a pagar ni cobrar). No afecta los reportes. */
  async cancel(id: string, input: Record<string, unknown>, actor: Actor) {
    const entry = await this.get(id);
    if (entry.status !== 'pending') throw new ConflictException('Solo se cancelan movimientos pendientes. Para uno confirmado, anúlalo.');
    const reason = text(input.reason, 'El motivo', 500)!;
    entry.status = 'cancelled';
    entry.metadata = { ...(entry.metadata ?? {}), cancelReason: reason };
    const saved = await this.wrap(() => this.entries.save(entry));
    await this.log(actor, 'finance.entry.cancel', saved, { reason });
    return saved;
  }

  /**
   * Anula un movimiento confirmado con un movimiento de reverso (mismo monto, resta en los
   * reportes). El original no cambia, salvo la marca de quién lo anuló.
   */
  async reverse(id: string, input: Record<string, unknown>, actor: Actor) {
    const reason = text(input.reason, 'El motivo', 500)!;
    const reversalDate = this.date(input.date ?? todayBogota(), 'La fecha de la anulación');
    await this.assertPeriodOpen(reversalDate);

    const saved = await this.wrap(() =>
      this.dataSource.transaction(async (m) => {
        const repo = m.getRepository(FinanceEntry);
        const original = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!original) throw new NotFoundException('Movimiento no encontrado');
        if (original.status !== 'posted') throw new ConflictException('Solo se anulan movimientos confirmados');
        if (original.reversesEntryId) throw new ConflictException('Un reverso no se puede anular; registra un movimiento nuevo');
        if (original.reversedByEntryId) throw new ConflictException('El movimiento ya fue anulado');
        if (reversalDate < original.accrualDate) throw new BadRequestException('La anulación no puede ser anterior al movimiento');

        const [{ n }] = await m.query(`SELECT nextval('finance_entry_seq')::int AS n`);
        const reversal = await repo.save(
          repo.create({
            entryNumber: `MOV-${reversalDate.slice(0, 4)}-${String(n).padStart(6, '0')}`,
            kind: original.kind,
            categoryId: original.categoryId,
            vendorId: original.vendorId,
            tenantId: original.tenantId,
            status: 'posted',
            accrualDate: reversalDate,
            paidDate: reversalDate,
            currency: original.currency,
            amountMinor: original.amountMinor,
            taxAmountMinor: original.taxAmountMinor,
            withholdingMinor: original.withholdingMinor,
            feeAmountMinor: original.feeAmountMinor,
            fxRate: original.fxRate,
            fxSource: original.fxSource,
            fxDate: original.fxDate,
            amountBaseMinor: original.amountBaseMinor,
            source: 'manual',
            reversesEntryId: original.id,
            documentType: original.documentType,
            documentNumber: original.documentNumber,
            description: `Anulación de ${original.entryNumber}: ${reason}`,
            metadata: { reason },
            createdBy: actor.id,
          }),
        );
        await repo.update({ id: original.id }, { reversedByEntryId: reversal.id });
        return reversal;
      }),
    );
    await this.log(actor, 'finance.entry.reverse', saved, { reverses: id, reason });
    return saved;
  }

  /** Cambia solo los datos no contables: descripción. */
  async annotate(id: string, input: Record<string, unknown>, actor: Actor) {
    const entry = await this.get(id);
    entry.description = text(input.description, 'La descripción', 1000, false);
    const saved = await this.entries.save(entry);
    await this.log(actor, 'finance.entry.annotate', saved, {});
    return saved;
  }

  // ── Comprobantes ────────────────────────────────────────

  async attach(id: string, file: Express.Multer.File | undefined, actor: Actor) {
    if (!file) throw new BadRequestException('Adjunta un archivo');
    if (file.size > MAX_DOCUMENT_BYTES) throw new BadRequestException('El archivo supera 10 MB');
    if (!DOCUMENT_MIMES.has(file.mimetype)) throw new BadRequestException('Formato no permitido (PDF, XML, PNG, JPG o WebP)');
    if (!this.storage.isEnabled()) throw new ConflictException('El almacenamiento de archivos no está configurado');
    const entry = await this.get(id);
    const safeName = (file.originalname || 'comprobante').replace(/[^\w.\- ]+/g, '_').slice(0, 150);
    const key = `finance/${entry.id}/${randomUUID()}-${safeName}`;
    await this.storage.putObject(key, file.buffer, file.mimetype);
    const previous = entry.documentKey;
    entry.documentKey = key;
    entry.documentName = safeName;
    entry.documentMime = file.mimetype;
    const saved = await this.entries.save(entry);
    await this.log(actor, 'finance.entry.attach', saved, { name: safeName, replaced: !!previous });
    return saved;
  }

  async document(id: string) {
    const entry = await this.get(id);
    if (!entry.documentKey) throw new NotFoundException('El movimiento no tiene comprobante');
    const data = await this.storage.getObject(entry.documentKey);
    return { data, name: entry.documentName ?? 'comprobante', mime: entry.documentMime ?? 'application/octet-stream' };
  }

  // ── Períodos ────────────────────────────────────────────

  async listPeriods() {
    return this.closes.find({ order: { period: 'DESC', closedAt: 'DESC' } });
  }

  async assertPeriodOpen(date: string) {
    const period = periodOf(date);
    const closed = await this.closes
      .createQueryBuilder('c')
      .where('c.period = :period AND c.reopenedAt IS NULL', { period })
      .getCount();
    if (closed) throw new ConflictException(`El período ${period} está cerrado`);
  }

  async closePeriod(period: string, input: Record<string, unknown>, actor: Actor) {
    if (!isPeriod(period)) throw new BadRequestException('Período inválido (AAAA-MM)');
    if (period >= periodOf(todayBogota())) throw new BadRequestException('Solo se cierran meses ya terminados');
    const pending = await this.entries
      .createQueryBuilder('e')
      .where(`to_char(e.accrualDate, 'YYYY-MM') = :period AND e.status = 'pending'`, { period })
      .getCount();
    if (pending && input.force !== true) {
      throw new ConflictException(`Hay ${pending} movimiento(s) pendiente(s) en ${period}. Confírmalos o cancélalos antes de cerrar.`);
    }
    const row = await this.wrap(async () => {
      try {
        return await this.closes.save(this.closes.create({ period, closedBy: actor.id, note: text(input.note, 'La nota', 500, false) }));
      } catch (err) {
        if ((err as { code?: string; driverError?: { code?: string } })?.driverError?.code === '23505') throw new ConflictException(`El período ${period} ya está cerrado`);
        throw err;
      }
    });
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'finance.period.close', targetType: 'finance_period', targetId: row.id, targetLabel: period });
    return row;
  }

  async reopenPeriod(period: string, input: Record<string, unknown>, actor: Actor) {
    if (!isPeriod(period)) throw new BadRequestException('Período inválido (AAAA-MM)');
    const reason = text(input.reason, 'El motivo', 500)!;
    const row = await this.closes.createQueryBuilder('c').where('c.period = :period AND c.reopenedAt IS NULL', { period }).getOne();
    if (!row) throw new NotFoundException(`El período ${period} no está cerrado`);
    row.reopenedAt = new Date();
    row.reopenedBy = actor.id;
    row.reopenReason = reason;
    const saved = await this.closes.save(row);
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'finance.period.reopen', targetType: 'finance_period', targetId: row.id, targetLabel: period, metadata: { reason } });
    return saved;
  }

  // ── Utilidades ──────────────────────────────────────────

  private date(v: unknown, field: string): string {
    if (!isIsoDate(v)) throw new BadRequestException(`${field} es inválida (AAAA-MM-DD)`);
    return v;
  }

  private money(v: unknown, currency: string, field: string): number {
    try {
      return toMinor(v, currency);
    } catch (err) {
      throw new BadRequestException(`${field}: ${(err as Error).message.toLowerCase()}`);
    }
  }

  private optionalMoney(v: unknown, currency: string, field: string): number | null {
    if (v == null || v === '') return null;
    try {
      return toMinor(v, currency, { allowZero: true });
    } catch (err) {
      throw new BadRequestException(`${field}: ${(err as Error).message.toLowerCase()}`);
    }
  }

  private async resolveRate(currency: string, date: string, manual: unknown) {
    if (currency === BASE_CURRENCY) return { rate: 1, source: 'base', date };
    if (manual != null && manual !== '') {
      const rate = Number(manual);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 1e7) throw new BadRequestException('Tasa de cambio inválida');
      return { rate, source: 'manual', date };
    }
    return this.fx.rateToBase(currency, date);
  }

  private async optionalTenant(v: unknown): Promise<string | null> {
    if (v == null || v === '') return null;
    if (typeof v !== 'string' || !UUID_RE.test(v)) throw new BadRequestException('Cuenta inválida');
    const exists = await this.tenants.exists({ where: { id: v }, withDeleted: true });
    if (!exists) throw new BadRequestException('La cuenta no existe');
    return v;
  }

  /** Traduce los rechazos de los triggers del libro a un 409 legible. */
  private async wrap<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const msg = financeDbError(err);
      if (msg) throw new ConflictException(msg);
      throw err;
    }
  }

  private async log(actor: Actor | null, action: string, entry: FinanceEntry, metadata: Record<string, unknown>) {
    if (!actor) return; // Los automáticos (sistema) quedan identificados por `source` y `external_ref`.
    await this.audit.log({
      adminUserId: actor.id,
      adminEmail: actor.email,
      action,
      targetType: 'finance_entry',
      targetId: entry.id,
      targetLabel: entry.entryNumber,
      metadata,
    });
  }
}
