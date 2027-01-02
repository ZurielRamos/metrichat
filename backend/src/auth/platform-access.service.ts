import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { TenantRole } from '../users/enums/tenant-role.enum';
import { hasPlatformPermission } from './platform-permissions';

const CACHE_TTL_MS = 30_000;

/**
 * Acceso de soporte a todas las cuentas.
 *
 * Un usuario de plataforma con `tenants.support` (owner y soporte de plataforma) entra a cualquier
 * cuenta activa con el rol `support`, sin que nadie lo agregue una por una. Como `tenants.support`
 * exige la verificación en dos pasos, durante el plazo para configurarla no se conceden. Se
 * modela como una membresía virtual (`virtual: true`) que se añade a `tenantRoles`, así todos los
 * controles que ya miran la membresía (guards, controladores por slug, websockets) y el frontend la
 * ven sin cambios. No existe una fila en `user_tenants`, por lo que nunca cuenta en el límite de
 * usuarios del plan. Las cuentas a las que sí pertenece conservan su rol propio.
 */
@Injectable()
export class PlatformAccessService {
  private cache: { at: number; tenants: Tenant[] } | null = null;

  constructor(@InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>) {}

  /** Olvida la lista en caché (al crear, renombrar, inhabilitar o eliminar una cuenta). */
  invalidate(): void {
    this.cache = null;
  }
  /** ¿Entra este usuario a todas las cuentas como `support`? */
  static grantsSupportAccess(user: { isSuperAdmin?: boolean; platformRole?: string | null } | null | undefined): boolean {
    return hasPlatformPermission(user, 'tenants.support');
  }

  private async activeTenants(): Promise<Tenant[]> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.tenants;
    const tenants = await this.tenantRepo.find({
      where: { isActive: true },
      select: { id: true, name: true, slug: true, iconPath: true, isActive: true, features: true, planStatus: true, trialEndsAt: true },
      order: { name: 'ASC' },
    });
    this.cache = { at: Date.now(), tenants };
    return tenants;
  }

  /** Añade las cuentas a las que aún no pertenece como membresías virtuales `support`. */
  async withSupportMemberships<T extends { tenantId: string }>(
    user: { id: string; isSuperAdmin?: boolean; platformRole?: string | null },
    memberships: T[],
  ): Promise<Array<T | VirtualMembership>> {
    if (!PlatformAccessService.grantsSupportAccess(user)) return memberships;
    const own = new Set(memberships.map((m) => m.tenantId));
    const virtual: VirtualMembership[] = (await this.activeTenants())
      .filter((t) => !own.has(t.id))
      .map((tenant) => ({
        id: `virtual:${tenant.id}`,
        userId: user.id,
        tenantId: tenant.id,
        role: TenantRole.SUPPORT,
        status: 'active',
        virtual: true,
        tenant,
      }));
    return [...memberships, ...virtual];
  }
}

export interface VirtualMembership {
  id: string;
  userId: string;
  tenantId: string;
  role: TenantRole.SUPPORT;
  status: 'active';
  virtual: true;
  tenant: Tenant;
}
