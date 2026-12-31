import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { DEFAULT_CATEGORIES, VENDOR_KINDS } from './finance-defaults';
import { ensureFinanceDbGuards } from './finance-db';
import { FinanceCategory, FinanceKind, FinanceVendor } from './entities/finance.entity';

export interface Actor {
  id: string;
  email: string;
}

/** Texto validado: recorta, exige si `required` y limita el largo. */
export function text(v: unknown, field: string, max: number, required = true): string | null {
  if (v == null || v === '') {
    if (required) throw new BadRequestException(`${field} es obligatorio`);
    return null;
  }
  if (typeof v !== 'string') throw new BadRequestException(`${field} inválido`);
  const t = v.trim();
  if (!t) {
    if (required) throw new BadRequestException(`${field} es obligatorio`);
    return null;
  }
  if (t.length > max) throw new BadRequestException(`${field} no puede superar ${max} caracteres`);
  return t;
}

/** Código de cuenta del PUC: solo dígitos, de 4 a 12 (clase, grupo, cuenta, subcuenta y auxiliares). */
export function accountCode(v: unknown, field: string): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (!/^\d{4,12}$/.test(s)) throw new BadRequestException(`${field} debe tener entre 4 y 12 dígitos (código del PUC)`);
  return s;
}

@Injectable()
export class FinanceCatalogService implements OnModuleInit {
  private readonly logger = new Logger(FinanceCatalogService.name);

  constructor(
    @InjectRepository(FinanceCategory) private readonly categories: Repository<FinanceCategory>,
    @InjectRepository(FinanceVendor) private readonly vendors: Repository<FinanceVendor>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  /** Instala las garantías de la base de datos y las categorías del sistema (idempotente). */
  async onModuleInit() {
    try {
      await ensureFinanceDbGuards(this.dataSource);
      await this.seedCategories();
    } catch (err) {
      this.logger.error(`No se pudo preparar el módulo financiero: ${(err as Error).message}`);
    }
  }

  private async seedCategories() {
    const byCode = new Map((await this.categories.find()).map((c) => [c.code, c]));
    let order = 0;
    for (const def of DEFAULT_CATEGORIES) {
      order += 10;
      if (byCode.has(def.code)) continue;
      const row = await this.categories.save(
        this.categories.create({
          code: def.code,
          name: def.name,
          kind: def.kind,
          isSystem: true,
          sortOrder: order,
          parentId: def.parent ? (byCode.get(def.parent)?.id ?? null) : null,
        }),
      );
      byCode.set(def.code, row);
    }
  }

  // ── Categorías ──────────────────────────────────────────

  listCategories() {
    return this.categories.find({ order: { sortOrder: 'ASC', name: 'ASC' } });
  }

  async categoryByCode(code: string): Promise<FinanceCategory> {
    const c = await this.categories.findOne({ where: { code } });
    if (!c) throw new NotFoundException(`Categoría ${code} no existe`);
    return c;
  }

  async createCategory(input: Record<string, unknown>, actor: Actor) {
    const name = text(input.name, 'El nombre', 120)!;
    const kind = input.kind as FinanceKind;
    if (kind !== 'income' && kind !== 'expense') throw new BadRequestException('El tipo debe ser ingreso o egreso');
    let parent: FinanceCategory | null = null;
    if (input.parentId) {
      parent = await this.categories.findOne({ where: { id: String(input.parentId) } });
      if (!parent) throw new BadRequestException('La categoría padre no existe');
      if (parent.kind !== kind) throw new BadRequestException('La categoría padre debe ser del mismo tipo');
    }
    const code = `${parent?.code ?? kind}.c_${Date.now().toString(36)}`;
    const row = await this.categories.save(
      this.categories.create({ code, name, kind, parentId: parent?.id ?? null, isSystem: false, sortOrder: 1000 }),
    );
    await this.log(actor, 'finance.category.create', 'finance_category', row.id, row.name);
    return row;
  }

  async updateCategory(id: string, input: Record<string, unknown>, actor: Actor) {
    const row = await this.categories.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Categoría no encontrada');
    if (input.name !== undefined) row.name = text(input.name, 'El nombre', 120)!;
    if (input.accountCode !== undefined) {
      if (!row.parentId) throw new BadRequestException('La cuenta contable se asigna a las subcategorías');
      row.accountCode = accountCode(input.accountCode, 'La cuenta contable');
    }
    if (input.isActive !== undefined) {
      if (row.isSystem && input.isActive === false) throw new BadRequestException('Las categorías del sistema no se pueden desactivar');
      row.isActive = !!input.isActive;
    }
    const saved = await this.categories.save(row);
    await this.log(actor, 'finance.category.update', 'finance_category', id, row.name);
    return saved;
  }

  async requireCategory(id: unknown, kind: FinanceKind): Promise<FinanceCategory> {
    if (typeof id !== 'string' || !id) throw new BadRequestException('La categoría es obligatoria');
    const c = await this.categories.findOne({ where: { id } });
    if (!c) throw new BadRequestException('La categoría no existe');
    if (!c.isActive) throw new ConflictException('La categoría está desactivada');
    if (c.kind !== kind) throw new BadRequestException(`La categoría "${c.name}" es de ${c.kind === 'income' ? 'ingresos' : 'egresos'}`);
    if (!c.parentId) throw new BadRequestException('Elige una subcategoría, no el grupo general');
    return c;
  }

  // ── Proveedores y clientes ──────────────────────────────

  listVendors() {
    return this.vendors.find({ order: { name: 'ASC' } });
  }

  async createVendor(input: Record<string, unknown>, actor: Actor) {
    const row = await this.vendors.save(this.vendors.create(this.vendorFields(input)));
    await this.log(actor, 'finance.vendor.create', 'finance_vendor', row.id, row.name);
    return row;
  }

  async updateVendor(id: string, input: Record<string, unknown>, actor: Actor) {
    const row = await this.vendors.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Proveedor no encontrado');
    Object.assign(row, this.vendorFields({ ...row, ...input }));
    if (input.isActive !== undefined) row.isActive = !!input.isActive;
    const saved = await this.vendors.save(row);
    await this.log(actor, 'finance.vendor.update', 'finance_vendor', id, row.name);
    return saved;
  }

  /** Proveedor de tipo pasarela con ese nombre; lo crea si no existe (registros automáticos). */
  ensurePaymentProviderVendor(name: string): Promise<FinanceVendor> {
    // Un solo intento a la vez por nombre: avisos simultáneos no crean el proveedor dos veces.
    let pending = this.vendorLocks.get(name);
    if (!pending) {
      pending = (async () => {
        const existing = await this.vendors.findOne({ where: { name, kind: 'payment_provider' }, order: { createdAt: 'ASC' } });
        return existing ?? this.vendors.save(this.vendors.create({ name, kind: 'payment_provider', isActive: true }));
      })().finally(() => this.vendorLocks.delete(name));
      this.vendorLocks.set(name, pending);
    }
    return pending;
  }

  private readonly vendorLocks = new Map<string, Promise<FinanceVendor>>();

  async requireVendor(id: unknown): Promise<FinanceVendor | null> {
    if (id == null || id === '') return null;
    if (typeof id !== 'string') throw new BadRequestException('Proveedor inválido');
    const v = await this.vendors.findOne({ where: { id } });
    if (!v) throw new BadRequestException('El proveedor no existe');
    if (!v.isActive) throw new ConflictException('El proveedor está desactivado');
    return v;
  }

  private vendorFields(input: Record<string, unknown>) {
    const kind = String(input.kind ?? 'supplier');
    if (!(VENDOR_KINDS as readonly string[]).includes(kind)) throw new BadRequestException('Tipo de proveedor inválido');
    const country = text(input.country, 'El país', 2, false);
    if (country && !/^[A-Za-z]{2}$/.test(country)) throw new BadRequestException('El país debe ser un código de 2 letras (p. ej. CO)');
    const email = text(input.email, 'El correo', 160, false);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Correo inválido');
    return {
      name: text(input.name, 'El nombre', 160)!,
      kind,
      country: country?.toUpperCase() ?? null,
      taxIdType: text(input.taxIdType, 'El tipo de documento', 20, false),
      taxId: text(input.taxId, 'El documento', 40, false),
      email,
      notes: text(input.notes, 'Las notas', 2000, false),
    };
  }

  private log(actor: Actor, action: string, targetType: string, targetId: string, label: string) {
    return this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action, targetType, targetId, targetLabel: label });
  }
}
