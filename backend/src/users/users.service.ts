import { assertCanBeMember, platformMemberConflict, retireMembershipsForPlatform, type RemovedMembership } from '../common/platform-membership';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { UserTenant } from './user-tenant.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AssignTenantDto } from './dto/assign-tenant.dto';
import { SyncTenantsDto } from './dto/sync-tenants.dto';
import { PlatformRole, isPlatformRole, resolvePlatformRole } from '../auth/platform-permissions';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(UserTenant)
    private readonly userTenantRepo: Repository<UserTenant>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(): Promise<User[]> {
    // Excluir membresías "removed": la relación tenantRoles es eager, por lo que
    // un find() normal traería también las desvinculadas. Usamos QueryBuilder con
    // un LEFT JOIN condicionado para que los usuarios sin cuentas sigan apareciendo.
    return this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect(
        'user.tenantRoles',
        'tenantRole',
        'tenantRole.status != :removed',
        { removed: 'removed' },
      )
      .leftJoinAndSelect('tenantRole.tenant', 'tenant')
      .orderBy('user.createdAt', 'DESC')
      .getMany();
  }

  async findOne(id: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }

  async create(dto: CreateUserDto): Promise<User> {
    const existing = await this.userRepo.findOne({ where: { email: dto.email } });
    if (existing) throw new ConflictException(`Email "${dto.email}" already exists`);

    // Alguien del equipo de la plataforma no se crea con cuentas asignadas.
    if (dto.isSuperAdmin && dto.tenantRoles?.length) throw platformMemberConflict();
    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const user = this.userRepo.create({
      name: dto.name,
      email: dto.email,
      password: hashedPassword,
      isSuperAdmin: dto.isSuperAdmin ?? false,
      platformRole: dto.isSuperAdmin ? PlatformRole.OWNER : null,
    } as Partial<User>);

    const savedUser = await this.userRepo.save(user);

    // Assign tenant roles if provided
    if (dto.tenantRoles?.length) {
      for (const tr of dto.tenantRoles) {
        const ut = this.userTenantRepo.create({
          userId: savedUser.id,
          tenantId: tr.tenantId,
          role: tr.role,
        });
        await this.userTenantRepo.save(ut);
      }
    }

    return this.findOne(savedUser.id);
  }

  async update(id: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findOne(id);
    // Inhabilitar al último owner activo dejaría la plataforma sin nadie que la administre.
    if (dto.isActive === false) await this.assertNotLastOwner(user);
    if (dto.password) {
      dto.password = await bcrypt.hash(dto.password, 10);
    }

    // El rol de plataforma solo se cambia por `setPlatformRole`; `isSuperAdmin` se traduce a él.
    const { isSuperAdmin, ...rest } = dto;
    delete (rest as { platformRole?: unknown }).platformRole;
    Object.assign(user, rest);
    await this.userRepo.save(user);
    if (isSuperAdmin !== undefined) {
      const current = resolvePlatformRole(user);
      if (isSuperAdmin) await this.setPlatformRole(id, PlatformRole.OWNER);
      else if (current === PlatformRole.OWNER) await this.setPlatformRole(id, null);
    }
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const user = await this.findOne(id);
    await this.assertNotLastOwner(user);
    await this.userRepo.remove(user);
  }

  // === Platform role management ===

  /** Equipo de plataforma: usuarios con algún rol de plataforma. */
  async listPlatformTeam() {
    const users = await this.userRepo
      .createQueryBuilder('user')
      .where('user.platformRole IS NOT NULL OR user.isSuperAdmin = true')
      .orderBy('user.createdAt', 'ASC')
      .getMany();
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      isActive: u.isActive,
      platformRole: resolvePlatformRole(u),
      twoFactorEnabled: !!u.twoFactorEnabledAt,
    }));
  }

  /**
   * Asigna o quita el rol de plataforma. Mantiene `isSuperAdmin` (legado) igual a
   * "es platform_owner" y impide dejar la plataforma sin ningún owner.
   */
  async setPlatformRole(userId: string, role: PlatformRole | string | null): Promise<User & { removedMemberships?: RemovedMembership[] }> {
    if (role !== null && !isPlatformRole(role)) {
      throw new BadRequestException('Rol de plataforma inválido');
    }
    const user = await this.findOne(userId);
    if (role !== PlatformRole.OWNER) await this.assertNotLastOwner(user);
    // Al recibir (o perder) un rol de plataforma empieza de cero el plazo para configurar la verificación.
    if (!resolvePlatformRole(user) !== !role) user.twoFactorGraceUntil = null;
    user.platformRole = role;
    user.isSuperAdmin = role === PlatformRole.OWNER;
    // El equipo de la plataforma no pertenece a cuentas: al recibir un rol se retiran sus membresías
    // (reversible, status = 'removed'). Si es el único propietario de una cuenta, no se hace el cambio.
    const removedMemberships = await this.userRepo.manager.transaction(async (m) => {
      const removed = role ? await retireMembershipsForPlatform(m, userId) : [];
      await m.getRepository(User).save(user);
      return removed;
    });
    return Object.assign(await this.findOne(userId), { removedMemberships });
  }

  /** `support` no se asigna por cuenta: lo da el rol de plataforma `platform_support`. */
  private assertNotSupportRole(role: string | undefined): void {
    if (role === 'support') {
      throw new BadRequestException('El rol de soporte no se asigna por cuenta: se otorga con el rol de plataforma Soporte');
    }
  }

  private async assertNotLastOwner(user: User): Promise<void> {
    if (resolvePlatformRole(user) !== PlatformRole.OWNER) return;
    const others = await this.userRepo
      .createQueryBuilder('user')
      .where('user.id != :id', { id: user.id })
      .andWhere('(user.isSuperAdmin = true OR user.platformRole = :owner)', { owner: PlatformRole.OWNER })
      .andWhere('user.isActive = true')
      .getCount();
    if (others === 0) {
      throw new BadRequestException('Debe existir al menos un owner de plataforma activo');
    }
  }

  // === Tenant role management ===

  async assignTenant(userId: string, dto: AssignTenantDto): Promise<UserTenant> {
    this.assertNotSupportRole(dto.role);
    assertCanBeMember(await this.findOne(userId)); // existe y no es del equipo de la plataforma

    const existing = await this.userTenantRepo.findOne({
      where: { userId, tenantId: dto.tenantId },
    });

    if (existing) {
      existing.role = dto.role;
      // Reactivar la membresía: si la fila venía de un "removed" (borrado lógico),
      // asignar de nuevo debe volver a ponerla en 'active'. De lo contrario el
      // usuario quedaría sin acceso pese a aparecer asignado.
      existing.status = 'active';
      return this.userTenantRepo.save(existing);
    }

    const ut = this.userTenantRepo.create({
      userId,
      tenantId: dto.tenantId,
      role: dto.role,
      status: 'active',
    });
    return this.userTenantRepo.save(ut);
  }

  async removeTenantRole(userId: string, tenantId: string): Promise<void> {
    const ut = await this.userTenantRepo.findOne({
      where: { userId, tenantId },
      loadEagerRelations: false,
    });
    if (!ut) throw new NotFoundException('Tenant role not found');
    await this.userTenantRepo.update({ id: ut.id }, { status: 'removed' });
  }

  /**
   * Reconcilia el conjunto completo de cuentas de un usuario en una sola
   * transacción atómica. `dto.roles` representa el estado final deseado:
   *   - las membresías presentes se crean o reactivan (status = 'active') con su rol;
   *   - las membresías existentes que ya no estén en la lista se marcan 'removed'.
   * Al ejecutarse en una transacción, nunca queda un estado intermedio donde el
   * usuario pierda todas sus cuentas si algo falla a mitad de camino.
   */
  async syncTenants(userId: string, dto: SyncTenantsDto): Promise<UserTenant[]> {
    await this.findOne(userId); // validar que el usuario existe

    // Deduplicar por tenantId (si llegan repetidos, gana el último) y validar.
    const desiredByTenant = new Map<string, string>();
    for (const r of dto.roles ?? []) {
      this.assertNotSupportRole(r.role);
      if (!r.tenantId) continue;
      desiredByTenant.set(r.tenantId, r.role);
    }

    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(UserTenant);
      // Sin relaciones eager: si el tenant fue borrado (soft-delete), `tenant`
      // llegaría null y un save() pondría tenant_id en NULL. Se actualiza por id.
      const existingRows = await repo.find({ where: { userId }, loadEagerRelations: false });
      const existingByTenant = new Map(existingRows.map((row) => [row.tenantId, row]));

      // 1. Crear o reactivar las cuentas deseadas.
      for (const [tenantId, role] of desiredByTenant) {
        const existing = existingByTenant.get(tenantId);
        if (existing) {
          await repo.update(
            { id: existing.id },
            { role: role as UserTenant['role'], status: 'active' },
          );
        } else {
          await repo.save(
            repo.create({
              userId,
              tenantId,
              role: role as UserTenant['role'],
              status: 'active',
            }),
          );
        }
      }

      // 2. Desvincular (soft-delete) las cuentas que ya no están en la lista.
      for (const existing of existingRows) {
        if (!desiredByTenant.has(existing.tenantId) && existing.status !== 'removed') {
          await repo.update({ id: existing.id }, { status: 'removed' });
        }
      }

      // Devolver el estado final activo con el tenant cargado.
      return repo.find({
        where: { userId, status: 'active' },
        relations: { tenant: true },
      });
    });
  }

  async getUserTenants(userId: string): Promise<UserTenant[]> {
    return this.userTenantRepo.find({
      where: { userId },
      relations: { tenant: true },
    });
  }

  async getUsersByTenant(tenantId: string): Promise<UserTenant[]> {
    return this.userTenantRepo.find({
      where: { tenantId },
      relations: { user: true },
    });
  }

  async checkEmailAvailability(email: string): Promise<{ available: boolean }> {
    const existing = await this.userRepo.findOne({ where: { email } });
    return { available: !existing };
  }

  async findByEmail(email: string): Promise<{ exists: boolean; user?: { id: string; name: string; email: string } }> {
    const user = await this.userRepo.findOne({ where: { email } });
    if (!user) return { exists: false };
    return { exists: true, user: { id: user.id, name: user.name, email: user.email } };
  }

  async getStats() {
    const total = await this.userRepo.count();
    const superAdmins = await this.userRepo.count({ where: { isSuperAdmin: true } });
    const active = await this.userRepo.count({ where: { isActive: true } });
    return { total, superAdmins, active, inactive: total - active };
  }
}
