import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { User } from '../users/user.entity';
import { UserTenant } from '../users/user-tenant.entity';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { AuthService } from '../auth/auth.service';
import { PlatformRole, isPlatformRole, resolvePlatformRole } from '../auth/platform-permissions';

/** Quién hace una acción de soporte (para la auditoría). */
export interface Actor {
  id: string;
  email: string;
}

export interface PeopleQuery {
  search?: string;
  status?: 'all' | 'active' | 'inactive' | 'pending';
  tenantId?: string;
  sort?: 'recent' | 'name' | 'lastLogin';
  page?: number;
  limit?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Las personas del directorio son los usuarios de cuentas (no el equipo de la plataforma). */
const CUSTOMER = 'u.platform_role IS NULL AND u.is_super_admin = false';

/**
 * Directorio de personas (usuarios de cuentas) y equipo de la plataforma, para el panel.
 *
 * Las personas las gestiona cada cuenta (invitaciones, roles, cupo del plan). Desde la plataforma
 * solo se consulta y se hacen acciones de soporte acotadas: enviar un enlace para restablecer la
 * contraseña, reenviar el acceso e inhabilitar. Cada acción exige un motivo y queda auditada.
 */
@Injectable()
export class PeopleService {
  private readonly logger = new Logger(PeopleService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserTenant) private readonly memberships: Repository<UserTenant>,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  private get frontendUrl() {
    return String(this.config.get('FRONTEND_URL', 'http://localhost:5173')).replace(/\/+$/, '');
  }

  // ───────────── Directorio ─────────────

  async list(q: PeopleQuery) {
    const limit = Math.min(Math.max(Number(q.limit) || 25, 1), 100);
    const page = Math.max(Number(q.page) || 1, 1);
    const params: unknown[] = [];
    const where: string[] = [CUSTOMER];
    const p = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };

    const search = (q.search ?? '').trim().toLowerCase();
    if (search) {
      const s = p(`%${search.replace(/[%_\\]/g, '\\$&')}%`);
      where.push(`(LOWER(u.name) LIKE ${s} OR LOWER(u.email) LIKE ${s} OR EXISTS (
        SELECT 1 FROM user_tenants st JOIN tenants stt ON stt.id = st.tenant_id
         WHERE st.user_id = u.id AND st.status <> 'removed' AND LOWER(stt.name) LIKE ${s}))`);
    }
    if (q.status === 'active') where.push('u.is_active = true');
    if (q.status === 'inactive') where.push('u.is_active = false');
    if (q.status === 'pending') where.push(`(u.needs_password_setup = true OR EXISTS (SELECT 1 FROM user_tenants pt WHERE pt.user_id = u.id AND pt.status = 'pending'))`);
    if (q.tenantId) {
      if (!UUID_RE.test(q.tenantId)) throw new BadRequestException('Cuenta inválida');
      where.push(`EXISTS (SELECT 1 FROM user_tenants ft WHERE ft.user_id = u.id AND ft.tenant_id = ${p(q.tenantId)} AND ft.status <> 'removed')`);
    }
    const order =
      q.sort === 'name' ? 'LOWER(u.name) ASC' : q.sort === 'lastLogin' ? 'u.last_login_at DESC NULLS LAST' : 'u.created_at DESC';

    const whereSql = where.join(' AND ');
    const [{ total }] = await this.users.query(`SELECT COUNT(*)::int AS total FROM users u WHERE ${whereSql}`, params);
    const rows: any[] = await this.users.query(
      `SELECT u.id, u.name, u.email, u.is_active, u.needs_password_setup, u.avatar_path, u.created_at, u.last_login_at
         FROM users u WHERE ${whereSql} ORDER BY ${order}, u.id LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );

    const ids = rows.map((r) => r.id);
    const ms: any[] = ids.length
      ? await this.users.query(
          `SELECT ut.user_id, ut.tenant_id, ut.role, ut.status, t.name AS tenant_name, t.slug
             FROM user_tenants ut JOIN tenants t ON t.id = ut.tenant_id
            WHERE ut.user_id = ANY($1::uuid[]) AND ut.status <> 'removed'
            ORDER BY t.name`,
          [ids],
        )
      : [];

    return {
      total,
      page,
      limit,
      data: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        isActive: r.is_active,
        needsPasswordSetup: r.needs_password_setup,
        avatarPath: r.avatar_path,
        createdAt: r.created_at,
        lastLoginAt: r.last_login_at,
        memberships: ms
          .filter((m) => m.user_id === r.id)
          .map((m) => ({ tenantId: m.tenant_id, tenantName: m.tenant_name, slug: m.slug, role: m.role, status: m.status })),
      })),
    };
  }

  async stats() {
    const [row] = await this.users.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE u.is_active)::int AS active,
        COUNT(*) FILTER (WHERE NOT u.is_active)::int AS inactive,
        COUNT(*) FILTER (WHERE u.created_at > now() - interval '30 days')::int AS "newLast30d",
        COUNT(*) FILTER (WHERE u.last_login_at > now() - interval '30 days')::int AS "activeLast30d",
        COUNT(*) FILTER (WHERE u.needs_password_setup OR EXISTS (SELECT 1 FROM user_tenants pt WHERE pt.user_id = u.id AND pt.status = 'pending'))::int AS pending
      FROM users u WHERE ${CUSTOMER}`);
    return row;
  }

  /** Ficha de una persona: datos, cuentas (también las retiradas) e historial de soporte y seguridad. */
  async detail(id: string) {
    const user = await this.customerOrFail(id);
    const memberships: any[] = await this.users.query(
      `SELECT ut.tenant_id, ut.role, ut.status, ut.created_at, t.name AS tenant_name, t.slug, t.plan_status, t.is_active AS tenant_active
         FROM user_tenants ut JOIN tenants t ON t.id = ut.tenant_id
        WHERE ut.user_id = $1 ORDER BY (ut.status = 'removed'), t.name`,
      [id],
    );
    const history: any[] = await this.users.query(
      `SELECT id, action, admin_email, admin_user_id, metadata, created_at FROM admin_audit_logs
        WHERE target_type = 'user' AND target_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [id],
    );
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      isActive: user.isActive,
      needsPasswordSetup: user.needsPasswordSetup,
      avatarPath: user.avatarPath,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      memberships: memberships.map((m) => ({
        tenantId: m.tenant_id,
        tenantName: m.tenant_name,
        slug: m.slug,
        role: m.role,
        status: m.status,
        since: m.created_at,
        planStatus: m.plan_status,
        tenantActive: m.tenant_active,
      })),
      history: history.map((h) => ({
        id: h.id,
        action: h.action,
        actorEmail: h.admin_email,
        byOther: h.admin_user_id !== id,
        metadata: h.metadata,
        createdAt: h.created_at,
      })),
    };
  }

  // ───────────── Acciones de soporte (con motivo) ─────────────

  private reasonOf(reason?: string) {
    const r = (reason ?? '').trim();
    if (r.length < 5) throw new BadRequestException('Escribe el motivo (mínimo 5 caracteres): queda en el registro.');
    return r.slice(0, 500);
  }

  private async customerOrFail(id: string): Promise<User> {
    if (!UUID_RE.test(id)) throw new NotFoundException('Persona no encontrada');
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Persona no encontrada');
    if (resolvePlatformRole(user)) throw new BadRequestException('Es parte del equipo de la plataforma: gestiónalo en «Equipo de la plataforma».');
    return user;
  }

  /** Envía un enlace para que la persona defina una contraseña nueva (nadie más la conoce). */
  async sendPasswordReset(id: string, actor: Actor, reason?: string) {
    const why = this.reasonOf(reason);
    const user = await this.customerOrFail(id);
    if (!user.isActive) throw new BadRequestException('La persona está inhabilitada: habilítala antes de enviarle el enlace.');
    const token = this.auth.generateSetupToken(user.id, user.email);
    await this.mail.sendPasswordReset({ to: user.email, name: user.name, resetUrl: `${this.frontendUrl}/setup-password?token=${token}&mode=reset` });
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'people.password_reset_sent', targetType: 'user', targetId: user.id, targetLabel: user.email, metadata: { reason: why } });
    return { status: 'sent' };
  }

  /** Reenvía el acceso a una cuenta: la invitación para definir contraseña o el aviso de acceso. */
  async resendAccess(id: string, tenantId: string, actor: Actor, reason?: string) {
    const why = this.reasonOf(reason);
    const user = await this.customerOrFail(id);
    const m = await this.memberships.findOne({ where: { userId: id, tenantId }, relations: { tenant: true } });
    if (!m || m.status === 'removed' || !m.tenant) throw new NotFoundException('La persona no pertenece a esa cuenta');
    const loginUrl = `${this.frontendUrl}/login`;
    if (user.needsPasswordSetup) {
      const token = this.auth.generateSetupToken(user.id, user.email);
      await this.mail.sendInvitation({ to: user.email, name: user.name, tenantName: m.tenant.name, role: m.role, setupUrl: `${this.frontendUrl}/setup-password?token=${token}` });
    } else {
      await this.mail.sendTenantAccess({ to: user.email, name: user.name, tenantName: m.tenant.name, role: m.role as any, loginUrl });
    }
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'people.access_resent', targetType: 'user', targetId: user.id, targetLabel: user.email, metadata: { reason: why, tenantId, tenantName: m.tenant.name } });
    return { status: 'sent' };
  }

  /** Inhabilita o habilita el acceso de una persona (no borra nada). */
  async setActive(id: string, isActive: boolean, actor: Actor, reason?: string) {
    const why = this.reasonOf(reason);
    const user = await this.customerOrFail(id);
    if (user.isActive === isActive) return { isActive };
    await this.users.update({ id }, { isActive });
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: isActive ? 'people.enabled' : 'people.disabled', targetType: 'user', targetId: user.id, targetLabel: user.email, metadata: { reason: why } });
    return { isActive };
  }

  // ───────────── Equipo de la plataforma ─────────────

  async team() {
    const rows = await this.users
      .createQueryBuilder('u')
      .where('u.platformRole IS NOT NULL OR u.isSuperAdmin = true')
      .orderBy('u.createdAt', 'ASC')
      .getMany();
    return rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      isActive: u.isActive,
      platformRole: resolvePlatformRole(u),
      twoFactorEnabled: !!u.twoFactorEnabledAt,
      needsPasswordSetup: u.needsPasswordSetup,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    }));
  }

  /**
   * Invita a alguien al equipo: usuario nuevo, sin cuentas, con un correo para definir su contraseña.
   * El equipo usa un usuario propio: si el correo ya es de un usuario de cuentas, no se mezcla.
   */
  async inviteTeamMember(body: { name?: string; email?: string; platformRole?: string }, actor: Actor) {
    const name = (body.name ?? '').trim();
    const email = (body.email ?? '').trim().toLowerCase();
    const role = body.platformRole;
    if (name.length < 2) throw new BadRequestException('Escribe el nombre');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestException('Correo inválido');
    if (!isPlatformRole(role)) throw new BadRequestException('Rol de plataforma inválido');
    const existing = await this.users.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException(
        resolvePlatformRole(existing)
          ? 'Esa persona ya es parte del equipo de la plataforma.'
          : 'Ese correo ya es de un usuario de cuentas. El equipo de la plataforma usa un usuario propio: invítalo con otro correo (por ejemplo, el de la empresa).',
      );
    }
    const user = await this.users.save(
      this.users.create({
        name,
        email,
        password: await bcrypt.hash(randomBytes(24).toString('base64url'), 10),
        isActive: true,
        needsPasswordSetup: true,
        platformRole: role,
        isSuperAdmin: role === PlatformRole.OWNER,
      } as Partial<User>),
    );
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'platform.role.set', targetType: 'user', targetId: user.id, targetLabel: email, metadata: { from: null, to: role, created: true, invited: true } });
    const emailSent = await this.sendTeamSetup(user);
    return { id: user.id, email, platformRole: role, emailSent };
  }

  /** Reenvía el correo para definir la contraseña a alguien del equipo que aún no entra. */
  async resendTeamSetup(id: string, actor: Actor) {
    const user = await this.users.findOne({ where: { id } });
    if (!user || !resolvePlatformRole(user)) throw new NotFoundException('No es parte del equipo de la plataforma');
    if (!user.needsPasswordSetup) throw new BadRequestException('Ya definió su contraseña. Si la olvidó, puede usar «¿Olvidaste tu contraseña?».');
    const emailSent = await this.sendTeamSetup(user);
    await this.audit.log({ adminUserId: actor.id, adminEmail: actor.email, action: 'platform.setup_resent', targetType: 'user', targetId: user.id, targetLabel: user.email });
    return { emailSent };
  }

  private async sendTeamSetup(user: User): Promise<boolean> {
    const token = this.auth.generateSetupToken(user.id, user.email);
    const url = `${this.frontendUrl}/setup-password?token=${token}`;
    try {
      await this.mail.sendRaw({
        to: user.email,
        subject: 'Te invitaron al equipo de Metri.chat',
        text: `Hola ${user.name}. Te invitaron al equipo de la plataforma Metri.chat. Define tu contraseña aquí (el enlace vence en 48 horas): ${url}\nAl entrar deberás configurar la verificación en dos pasos.`,
        html: `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a">
          <h2 style="font-size:20px">Te invitaron al equipo de Metri.chat</h2>
          <p style="color:#4b5563;font-size:14px;line-height:1.6">Hola <strong>${user.name.replace(/</g, '&lt;')}</strong>, ya tienes un usuario en el equipo de la plataforma. Define tu contraseña con el botón (el enlace vence en 48 horas).</p>
          <p><a href="${url}" style="display:inline-block;background:#454898;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">Definir contraseña</a></p>
          <p style="color:#6b7280;font-size:13px">Al entrar deberás configurar la verificación en dos pasos.</p></div>`,
      });
      return true;
    } catch (err) {
      this.logger.warn(`No se pudo enviar el correo de acceso a ${user.email}: ${(err as Error).message}`);
      return false;
    }
  }
}
