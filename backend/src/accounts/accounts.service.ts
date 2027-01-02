import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { AuditService } from '../audit/audit.service';
import { TenantAuditService } from '../audit/tenant-audit.service';
import { PlatformAccessService } from '../auth/platform-access.service';
import { resolvePlatformRole } from '../auth/platform-permissions';

/** Quién hace la acción (para la auditoría). */
export interface Actor {
  id: string;
  email: string;
  name?: string;
  ip?: string | null;
  userAgent?: string | null;
  platformRole?: string | null;
}

export type AccountStatusFilter = 'all' | 'active' | 'inactive' | 'trial' | 'expired' | 'paid' | 'dev';
export type AccountSort = 'recent' | 'name' | 'activity' | 'credits' | 'seats';

export interface AccountsQuery {
  search?: string;
  status?: AccountStatusFilter;
  sort?: AccountSort;
  page?: number | string;
  limit?: number | string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: AccountStatusFilter[] = ['all', 'active', 'inactive', 'trial', 'expired', 'paid', 'dev'];
const SORTS: Record<AccountSort, string> = {
  recent: 'created_at DESC',
  name: 'LOWER(name) ASC',
  activity: 'last_activity_at DESC NULLS LAST',
  credits: 'credits DESC',
  seats: 'seats_used DESC',
};

/** Miembros que ocupan cupo del plan: activos e invitados, sin contar soporte (misma regla que las invitaciones). */
const SEAT_SQL = `ut.status IN ('active','pending') AND ut.role <> 'support'`;

/**
 * Columnas calculadas de cada cuenta. Todas salen de índices por cuenta (mensajes por
 * `tenant_id, created_at`, membresías por cuenta), así que el costo crece con las cuentas de la
 * página y no con el volumen de mensajes.
 */
const ACCOUNT_SELECT = `
  t.id, t.name, t.slug, t.icon_path, t.is_active, t.is_dev, t.plan_status, t.trial_ends_at, t.max_agents, t.created_at, t.updated_at,
  COALESCE(b.available, 0)::float AS credits,
  (SELECT COUNT(*)::int FROM user_tenants ut WHERE ut.tenant_id = t.id AND ${SEAT_SQL}) AS seats_used,
  o.owner_id, o.owner_name, o.owner_email,
  sp.plan_name, sp.plan_ends_at,
  GREATEST(
    (SELECT MAX(u.last_login_at) FROM user_tenants ut JOIN users u ON u.id = ut.user_id WHERE ut.tenant_id = t.id AND ut.status = 'active'),
    (SELECT m.created_at FROM messages m WHERE m.tenant_id = t.id ORDER BY m.created_at DESC LIMIT 1)
  ) AS last_activity_at`;

const ACCOUNT_JOINS = `
  LEFT JOIN credit_balances b ON b.tenant_id = t.id
  LEFT JOIN LATERAL (
    SELECT u.id AS owner_id, u.name AS owner_name, u.email AS owner_email
      FROM user_tenants ut JOIN users u ON u.id = ut.user_id
     WHERE ut.tenant_id = t.id AND ut.role = 'owner' AND ut.status = 'active'
     ORDER BY ut.created_at ASC LIMIT 1
  ) o ON true
  LEFT JOIN LATERAL (
    SELECT p.name AS plan_name,
           (SELECT MAX(s2.ends_at) FROM tenant_subscriptions s2 WHERE s2.tenant_id = t.id AND s2.status = 'active') AS plan_ends_at
      FROM tenant_subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.tenant_id = t.id AND s.status = 'active' AND (s.starts_at IS NULL OR s.starts_at <= now())
     ORDER BY s.starts_at DESC NULLS LAST LIMIT 1
  ) sp ON true`;

const toRow = (r: any) => ({
  id: r.id as string,
  name: r.name as string,
  slug: r.slug as string,
  iconPath: (r.icon_path as string | null) ?? null,
  isActive: !!r.is_active,
  isDev: !!r.is_dev,
  planStatus: r.plan_status as 'active' | 'trial' | 'expired',
  trialEndsAt: r.trial_ends_at ?? null,
  maxAgents: Number(r.max_agents),
  seatsUsed: Number(r.seats_used ?? 0),
  credits: Number(r.credits ?? 0),
  owner: r.owner_id ? { id: r.owner_id as string, name: r.owner_name as string, email: r.owner_email as string } : null,
  plan: r.plan_name ? { name: r.plan_name as string, endsAt: r.plan_ends_at ?? null } : null,
  lastActivityAt: r.last_activity_at ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/**
 * Administración de cuentas desde el panel de la plataforma.
 *
 * Consulta (listado paginado, ficha con uso, personas, créditos y actividad) para todo el equipo
 * con `tenants.read`; cambios (configuración, inhabilitar, eliminar) solo con `tenants.manage`, y
 * la entrada de soporte con `tenants.support`. Cada cambio pide motivo cuando afecta a la gente de
 * la cuenta y queda en la auditoría de la plataforma; la entrada de soporte también queda en la
 * actividad de la propia cuenta, a la vista de su propietario.
 */
@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly audit: AuditService,
    private readonly tenantAudit: TenantAuditService,
    private readonly platformAccess: PlatformAccessService,
  ) {}

  // ───────────── Listado ─────────────

  async list(q: AccountsQuery) {
    const limit = Math.min(Math.max(Number(q.limit) || 25, 1), 100);
    const page = Math.max(Math.floor(Number(q.page)) || 1, 1);
    const status: AccountStatusFilter = STATUSES.includes(q.status as AccountStatusFilter) ? (q.status as AccountStatusFilter) : 'all';
    const sort: AccountSort = (Object.keys(SORTS) as AccountSort[]).includes(q.sort as AccountSort) ? (q.sort as AccountSort) : 'recent';
    const params: unknown[] = [];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where: string[] = ['t.deleted_at IS NULL'];
    const search = String(q.search ?? '').trim().toLowerCase().slice(0, 100);
    if (search) {
      const s = p(`%${search.replace(/[%_\\]/g, '\\$&')}%`);
      where.push(`(LOWER(t.name) LIKE ${s} OR LOWER(t.slug) LIKE ${s} OR EXISTS (
        SELECT 1 FROM user_tenants su JOIN users u ON u.id = su.user_id
         WHERE su.tenant_id = t.id AND su.role = 'owner' AND su.status = 'active' AND (LOWER(u.email) LIKE ${s} OR LOWER(u.name) LIKE ${s})))`);
    }
    if (status === 'active') where.push('t.is_active = true');
    if (status === 'inactive') where.push('t.is_active = false');
    if (status === 'trial') where.push(`t.plan_status = 'trial'`);
    if (status === 'expired') where.push(`t.plan_status = 'expired'`);
    if (status === 'dev') where.push('t.is_dev = true');
    if (status === 'paid') {
      where.push(`EXISTS (SELECT 1 FROM tenant_subscriptions ps WHERE ps.tenant_id = t.id AND ps.status = 'active')`);
    }
    const whereSql = where.join(' AND ');
    const [{ total }] = await this.tenants.query(`SELECT COUNT(*)::int AS total FROM tenants t WHERE ${whereSql}`, params);
    const rows: any[] = await this.tenants.query(
      `SELECT * FROM (SELECT ${ACCOUNT_SELECT} FROM tenants t ${ACCOUNT_JOINS} WHERE ${whereSql}) a
        ORDER BY ${SORTS[sort]}, id LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { total, page, limit, data: rows.map(toRow) };
  }

  async stats() {
    const [row] = await this.tenants.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE t.is_active)::int AS active,
        COUNT(*) FILTER (WHERE NOT t.is_active)::int AS inactive,
        COUNT(*) FILTER (WHERE t.plan_status = 'trial')::int AS trial,
        COUNT(*) FILTER (WHERE t.plan_status = 'expired')::int AS expired,
        COUNT(ps.tenant_id)::int AS paid,
        COUNT(*) FILTER (WHERE t.created_at > now() - interval '30 days')::int AS "newLast30d"
      FROM tenants t
      LEFT JOIN (SELECT DISTINCT tenant_id FROM tenant_subscriptions WHERE status = 'active') ps ON ps.tenant_id = t.id
      WHERE t.deleted_at IS NULL`);
    return row;
  }

  // ───────────── Ficha ─────────────

  private async rowOrFail(id: string) {
    if (!UUID_RE.test(id)) throw new NotFoundException('Cuenta no encontrada');
    const [row] = await this.tenants.query(
      `SELECT ${ACCOUNT_SELECT} FROM tenants t ${ACCOUNT_JOINS} WHERE t.id = $1 AND t.deleted_at IS NULL`,
      [id],
    );
    if (!row) throw new NotFoundException('Cuenta no encontrada');
    return row;
  }

  async overview(id: string) {
    const account = toRow(await this.rowOrFail(id));
    const [usage] = await this.tenants.query(
      `SELECT
         (SELECT COUNT(*)::int FROM clients c WHERE c.tenant_id = $1 AND c.deleted_at IS NULL) AS contacts,
         (SELECT COUNT(*)::int FROM clients c WHERE c.tenant_id = $1 AND c.deleted_at IS NULL AND c.created_at > now() - interval '30 days') AS "contactsLast30d",
         (SELECT COUNT(*)::int FROM conversations cv WHERE cv.tenant_id = $1 AND cv.status = 'open') AS "openConversations",
         (SELECT COUNT(*)::int FROM messages m WHERE m.tenant_id = $1 AND m.created_at > now() - interval '30 days') AS "messagesLast30d",
         (SELECT COUNT(*)::int FROM messages m WHERE m.tenant_id = $1 AND m.created_at > now() - interval '30 days' AND m.direction = 'outbound') AS "outboundLast30d",
         (SELECT COUNT(*)::int FROM campaigns cp WHERE cp.tenant_id = $1) AS campaigns,
         (SELECT COUNT(*)::int FROM campaigns cp WHERE cp.tenant_id = $1 AND cp.status = 'active') AS "activeCampaigns",
         (SELECT COUNT(*)::int FROM automations a WHERE a.tenant_id = $1) AS automations,
         (SELECT COUNT(*)::int FROM automations a WHERE a.tenant_id = $1 AND a.status = 'active') AS "activeAutomations",
         (SELECT COUNT(*)::int FROM teams tm WHERE tm.tenant_id = $1) AS teams`,
      [id],
    );
    const channels: any[] = await this.tenants.query(
      `SELECT channel, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'connected')::int AS connected
         FROM inboxes WHERE tenant_id = $1 AND deleted_at IS NULL GROUP BY channel ORDER BY total DESC`,
      [id],
    );
    const members: any[] = await this.tenants.query(
      `SELECT u.id, u.name, u.email, u.is_active, u.needs_password_setup, u.last_login_at, u.platform_role, u.is_super_admin,
              ut.role, ut.status, ut.created_at AS since
         FROM user_tenants ut JOIN users u ON u.id = ut.user_id
        WHERE ut.tenant_id = $1 AND ut.status <> 'removed'
        ORDER BY CASE ut.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, LOWER(u.name)`,
      [id],
    );
    return {
      ...account,
      usage,
      channels,
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        isActive: m.is_active,
        needsPasswordSetup: m.needs_password_setup,
        lastLoginAt: m.last_login_at,
        role: m.role,
        status: m.status,
        since: m.since,
        countsSeat: m.role !== 'support' && (m.status === 'active' || m.status === 'pending'),
        isPlatform: !!m.platform_role || !!m.is_super_admin,
      })),
    };
  }

  /** Movimientos de créditos (paginado), para consulta. */
  async transactions(id: string, q: { page?: number | string; limit?: number | string }) {
    await this.rowOrFail(id);
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 100);
    const page = Math.max(Math.floor(Number(q.page)) || 1, 1);
    const [{ total }] = await this.tenants.query(`SELECT COUNT(*)::int AS total FROM credit_transactions WHERE tenant_id = $1`, [id]);
    const rows: any[] = await this.tenants.query(
      `SELECT id, type, amount::float AS amount, balance_after::float AS "balanceAfter", source, description, created_at AS "createdAt"
         FROM credit_transactions WHERE tenant_id = $1 ORDER BY created_at DESC, id LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      [id],
    );
    return { total, page, limit, data: rows };
  }

  /**
   * Actividad de la cuenta:
   * - `panel`: lo que hizo el equipo de la plataforma sobre la cuenta desde el panel.
   * - `support`: lo que hizo el equipo de la plataforma dentro de la cuenta (entradas y cambios).
   */
  async activity(id: string, q: { source?: string; page?: number | string; limit?: number | string }) {
    await this.rowOrFail(id);
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 100);
    const page = Math.max(Math.floor(Number(q.page)) || 1, 1);
    const offset = (page - 1) * limit;
    if (q.source === 'support') {
      const [{ total }] = await this.tenants.query(
        `SELECT COUNT(*)::int AS total FROM tenant_audit_logs WHERE tenant_id = $1 AND via_platform = true`,
        [id],
      );
      const rows: any[] = await this.tenants.query(
        `SELECT id, action, actor_label AS "actorLabel", actor_role AS "actorRole", target_type AS "targetType", metadata, created_at AS "createdAt"
           FROM tenant_audit_logs WHERE tenant_id = $1 AND via_platform = true
          ORDER BY created_at DESC, id LIMIT ${limit} OFFSET ${offset}`,
        [id],
      );
      return { total, page, limit, data: rows };
    }
    const [{ total }] = await this.tenants.query(`SELECT COUNT(*)::int AS total FROM admin_audit_logs WHERE target_id = $1`, [id]);
    const rows: any[] = await this.tenants.query(
      `SELECT id, action, admin_email AS "actorLabel", target_type AS "targetType", metadata, created_at AS "createdAt"
         FROM admin_audit_logs WHERE target_id = $1 ORDER BY created_at DESC, id LIMIT ${limit} OFFSET ${offset}`,
      [id],
    );
    return { total, page, limit, data: rows };
  }

  // ───────────── Cambios ─────────────

  private reasonOf(reason?: unknown) {
    const r = typeof reason === 'string' ? reason.trim() : '';
    if (r.length < 5) throw new BadRequestException('Escribe el motivo (mínimo 5 caracteres): queda en el registro.');
    return r.slice(0, 500);
  }

  private async tenantOrFail(id: string): Promise<Tenant> {
    if (!UUID_RE.test(id)) throw new NotFoundException('Cuenta no encontrada');
    const tenant = await this.tenants.findOne({ where: { id } });
    if (!tenant) throw new NotFoundException('Cuenta no encontrada');
    return tenant;
  }

  private async seatsUsed(id: string): Promise<number> {
    const [{ n }] = await this.tenants.query(`SELECT COUNT(*)::int AS n FROM user_tenants ut WHERE ut.tenant_id = $1 AND ${SEAT_SQL}`, [id]);
    return n;
  }

  /** Datos de la cuenta que gestiona la plataforma. La dirección (slug) no se cambia desde aquí. */
  async update(id: string, body: Record<string, unknown>, actor: Actor) {
    const tenant = await this.tenantOrFail(id);
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 100) throw new BadRequestException('El nombre debe tener entre 2 y 100 caracteres');
      if (name !== tenant.name) changes.name = { from: tenant.name, to: name };
      tenant.name = name;
    }
    if (body.maxAgents !== undefined) {
      const max = Number(body.maxAgents);
      if (!Number.isInteger(max) || max < 1 || max > 1000) throw new BadRequestException('El cupo de usuarios debe ser un entero entre 1 y 1000');
      const used = await this.seatsUsed(id);
      if (max < used) {
        throw new BadRequestException(`La cuenta ya tiene ${used} usuarios (activos o invitados). El cupo no puede ser menor: primero deben retirar a alguien desde la cuenta.`);
      }
      if (max !== tenant.maxAgents) changes.maxAgents = { from: tenant.maxAgents, to: max };
      tenant.maxAgents = max;
    }
    if (body.isDev !== undefined) {
      if (typeof body.isDev !== 'boolean') throw new BadRequestException('Valor inválido para «cuenta de desarrollo»');
      if (body.isDev !== tenant.isDev) changes.isDev = { from: tenant.isDev, to: body.isDev };
      tenant.isDev = body.isDev;
    }
    if (Object.keys(changes).length === 0) return this.overview(id);
    await this.tenants.save(tenant);
    if (changes.name) this.platformAccess.invalidate();
    await this.audit.log({
      adminUserId: actor.id,
      adminEmail: actor.email,
      action: 'tenant.update',
      targetType: 'tenant',
      targetId: id,
      targetLabel: tenant.name,
      metadata: { changes },
    });
    return this.overview(id);
  }

  /** Inhabilita o reactiva la cuenta. Inhabilitada, nadie entra (ni sus miembros ni soporte); no se borra nada. */
  async setActive(id: string, isActive: boolean, reasonInput: unknown, actor: Actor) {
    const reason = this.reasonOf(reasonInput);
    const tenant = await this.tenantOrFail(id);
    if (tenant.isActive === isActive) return { isActive };
    await this.tenants.update({ id }, { isActive });
    this.platformAccess.invalidate();
    await this.audit.log({
      adminUserId: actor.id,
      adminEmail: actor.email,
      action: isActive ? 'tenant.activated' : 'tenant.deactivated',
      targetType: 'tenant',
      targetId: id,
      targetLabel: tenant.name,
      metadata: { reason },
    });
    return { isActive };
  }

  /**
   * Elimina la cuenta (borrado lógico: los datos se conservan y se puede recuperar desde la base).
   * Exige que esté inhabilitada antes, el nombre exacto como confirmación y el motivo.
   */
  async remove(id: string, body: { confirmName?: unknown; reason?: unknown }, actor: Actor) {
    const reason = this.reasonOf(body?.reason);
    const tenant = await this.tenantOrFail(id);
    if (tenant.isActive) throw new ConflictException('Inhabilita la cuenta antes de eliminarla.');
    if (typeof body?.confirmName !== 'string' || body.confirmName.trim() !== tenant.name) {
      throw new BadRequestException('Escribe el nombre exacto de la cuenta para confirmar.');
    }
    await this.tenants.softRemove(tenant);
    this.platformAccess.invalidate();
    await this.audit.log({
      adminUserId: actor.id,
      adminEmail: actor.email,
      action: 'tenant.delete',
      targetType: 'tenant',
      targetId: id,
      targetLabel: tenant.name,
      metadata: { slug: tenant.slug, reason },
    });
    return { deleted: true };
  }

  /**
   * Registra que alguien del equipo de la plataforma entra a la cuenta como soporte. Queda en la
   * auditoría de la plataforma y en la actividad de la cuenta (la ve su propietario). El acceso en
   * sí lo da la membresía virtual de soporte; aquí solo se verifica que sea posible.
   */
  async supportEntry(id: string, reasonInput: unknown, actor: Actor) {
    const reason = this.reasonOf(reasonInput);
    const tenant = await this.tenantOrFail(id);
    if (!tenant.isActive) throw new ConflictException('La cuenta está inhabilitada: nadie puede entrar hasta que se reactive.');
    await this.audit.log({
      adminUserId: actor.id,
      adminEmail: actor.email,
      action: 'tenant.support_entered',
      targetType: 'tenant',
      targetId: id,
      targetLabel: tenant.name,
      metadata: { reason },
    });
    await this.tenantAudit.log({
      tenantId: id,
      actorType: 'user',
      actorId: actor.id,
      actorLabel: `${actor.name ?? actor.email} (${actor.email})`.slice(0, 255),
      actorRole: actor.platformRole ?? null,
      viaPlatform: true,
      ip: actor.ip ?? null,
      userAgent: actor.userAgent ?? null,
      action: 'platform.support_entered',
      targetType: 'tenant',
      targetId: id,
      metadata: { reason },
    });
    return { slug: tenant.slug };
  }

  static actorOf(req: any): Actor {
    const ua = req.headers?.['user-agent'];
    return {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      ip: (req.ip ?? null)?.toString().slice(0, 64) ?? null,
      userAgent: (Array.isArray(ua) ? ua[0] : ua)?.slice(0, 255) ?? null,
      platformRole: resolvePlatformRole(req.user),
    };
  }
}
