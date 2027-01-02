import { Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from '../users/user.entity';
import { platformClaims, resolvePlatformRole } from './platform-permissions';
import { PlatformAccessService, type VirtualMembership } from './platform-access.service';
import { TwoFactorService, type LoginMethod } from './two-factor/two-factor.service';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';

/** Propósito del token intermedio entre la contraseña y el segundo paso. No es una sesión. */
export const TWO_FACTOR_CHALLENGE = '2fa-challenge';
const CHALLENGE_TTL = '5m';

type SessionUser = Pick<User, 'id' | 'name' | 'email' | 'isSuperAdmin' | 'platformRole' | 'needsOnboarding' | 'tenantRoles'> &
  Partial<Pick<User, 'needsPasswordSetup' | 'twoFactorEnabledAt' | 'twoFactorGraceUntil'>>;

/** Respuesta cuando la contraseña es correcta pero falta el segundo paso. */
export interface TwoFactorChallenge {
  requires2fa: true;
  challengeToken: string;
  user: { name: string; email: string };
  /** Métodos con los que puede completar el ingreso y el que se ofrece primero. */
  methods: LoginMethod[];
  preferred: LoginMethod | null;
}

/**
 * Sesiones. Regla de la verificación en dos pasos: un usuario de plataforma solo tiene sus permisos de
 * plataforma (incluido `isSuperAdmin` y el acceso de soporte a todas las cuentas) en una sesión
 * verificada (`mfa: true` en el JWT). Sin ella entra como cualquier persona: solo a sus propias cuentas.
 * Las sesiones abiertas antes de este cambio no tienen `mfa`, así que pierden esos permisos hasta
 * volver a entrar.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @Optional() private readonly platformAccess?: PlatformAccessService,
    @Optional() private readonly twoFactor?: TwoFactorService,
  ) {}

  /**
   * El usuario tal como cuenta para los permisos.
   *  - Sesión verificada, o sin rol de plataforma: sin cambios.
   *  - Dentro del plazo para configurar la verificación: conserva su rol de plataforma (puede usar el
   *    panel) con `twoFactorGrace`, que niega los permisos críticos, y sin `isSuperAdmin`, que es lo que
   *    da acceso a las cuentas de clientes.
   *  - En otro caso: sin privilegios de plataforma.
   */
  static effective<T extends { isSuperAdmin?: boolean; platformRole?: string | null }>(user: T, mfa: boolean, inGrace = false): T & { twoFactorGrace?: boolean } {
    if (mfa || !resolvePlatformRole(user)) return user;
    if (inGrace) return { ...user, isSuperAdmin: false, platformRole: resolvePlatformRole(user), twoFactorGrace: true };
    return { ...user, isSuperAdmin: false, platformRole: null };
  }

  /** Días para configurar la verificación desde que se necesita (`TWO_FACTOR_GRACE_DAYS`, 0 = de inmediato). */
  private get graceDays(): number {
    const n = Number(this.configService.get('TWO_FACTOR_GRACE_DAYS', 7));
    return Number.isFinite(n) && n >= 0 ? Math.min(n, 90) : 7;
  }

  /**
   * Plazo de un usuario de plataforma que aún no configuró la verificación. La primera vez que se
   * necesita, se fija y se guarda. Devuelve la fecha límite y si sigue vigente.
   */
  private async graceOf(user: Pick<User, 'id' | 'isSuperAdmin' | 'platformRole' | 'twoFactorEnabledAt' | 'twoFactorGraceUntil'>) {
    if (!resolvePlatformRole(user) || user.twoFactorEnabledAt) return { until: null as Date | null, active: false };
    let until = user.twoFactorGraceUntil ?? null;
    if (!until) {
      until = new Date(Date.now() + this.graceDays * 86_400_000);
      // Solo si nadie lo fijó antes (dos peticiones a la vez no lo extienden).
      await this.userRepo
        .createQueryBuilder()
        .update()
        .set({ twoFactorGraceUntil: until })
        .where('id = :id AND two_factor_grace_until IS NULL', { id: user.id })
        .execute();
      const fresh = await this.userRepo.findOne({ where: { id: user.id }, select: { id: true, twoFactorGraceUntil: true }, loadEagerRelations: false });
      until = fresh?.twoFactorGraceUntil ?? until;
    }
    return { until, active: until.getTime() > Date.now() };
  }

  /** Cuentas del usuario más, si es soporte de plataforma, todas las demás como `support`. */
  private async membershipsOf(user: User, activeRoles: User['tenantRoles']) {
    if (!this.platformAccess) return activeRoles;
    return this.platformAccess.withSupportMemberships(user, activeRoles);
  }

  /** Generate a short-lived token for password setup/reset */
  generateSetupToken(userId: string, email: string): string {
    return this.jwtService.sign(
      { sub: userId, email, purpose: 'password-setup' },
      { expiresIn: '48h' },
    );
  }

  /** Verify a setup token */
  verifySetupToken(token: string): { sub: string; email: string; purpose: string } | null {
    try {
      return this.jwtService.verify(token) as { sub: string; email: string; purpose: string };
    } catch {
      return null;
    }
  }

  async login(email: string, password: string) {
    const user = await this.userRepo.findOne({
      where: { email },
      select: {
        id: true,
        email: true,
        password: true,
        name: true,
        isSuperAdmin: true,
        platformRole: true,
        isActive: true,
        needsOnboarding: true,
        twoFactorEnabledAt: true,
        twoFactorGraceUntil: true,
      },
      relations: {
        tenantRoles: { tenant: true },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Usuario desactivado');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.startSession(user);
  }

  /** Login or register with Google OAuth token */
  async loginWithGoogle(credential: string) {
    // The credential can be either an ID token or an access token
    let email: string;
    let picture: string | undefined;

    // Try to fetch user info from Google using it as an access token
    try {
      const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${credential}` },
      });
      if (!response.ok) throw new Error('Invalid token');
      const googleUser = await response.json();
      email = googleUser.email;
      picture = googleUser.picture;
      if (!googleUser.email_verified) {
        throw new UnauthorizedException('El email de Google no está verificado');
      }
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Token de Google inválido');
    }

    return this.loginExistingUser(email, picture);
  }

  /**
   * Resuelve la identidad de un token de acceso de Google. Exige correo verificado.
   * Lo usa el registro autoservicio; el login conserva su propia lógica.
   */
  async fetchGoogleProfile(credential: string): Promise<{ email: string; name: string; picture?: string }> {
    let googleUser: { email?: string; name?: string; picture?: string; email_verified?: boolean };
    try {
      const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${credential}` },
      });
      if (!response.ok) throw new Error('Invalid token');
      googleUser = await response.json();
    } catch {
      throw new UnauthorizedException('Token de Google inválido');
    }
    if (!googleUser.email || !googleUser.email_verified) {
      throw new UnauthorizedException('El email de Google no está verificado');
    }
    return {
      email: googleUser.email.trim().toLowerCase(),
      name: (googleUser.name || googleUser.email.split('@')[0]).trim(),
      picture: googleUser.picture,
    };
  }

  /**
   * Inicio de sesión con proveedor externo (Google web, Firebase): solo usuarios que ya
   * existen y están activos. Emite el mismo JWT y respuesta que el login con contraseña.
   */
  async loginExistingUser(email: string, picture?: string) {
    const user = await this.userRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.tenantRoles', 'tr')
      .leftJoinAndSelect('tr.tenant', 'tenant')
      .where('LOWER(u.email) = LOWER(:email)', { email })
      .getOne();

    if (!user) {
      // User doesn't exist — reject (only existing users can login with Google)
      throw new UnauthorizedException(
        `El correo ${email} no está registrado en la plataforma. Pide al administrador de tu empresa que te invite.`,
      );
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Usuario desactivado');
    }

    // Update avatar if user doesn't have one
    if (!user.avatarPath && picture) {
      user.avatarPath = picture;
      await this.userRepo.save(user);
    }

    return this.startSession({ ...user, needsPasswordSetup: false } as User);
  }

  /**
   * Primer factor ya comprobado. Si es usuario de plataforma con la verificación activa, pide el
   * segundo paso (sin emitir sesión). Si es de plataforma y aún no la configuró, emite una sesión sin
   * permisos de plataforma y avisa que debe configurarla.
   */
  async startSession(user: SessionUser): Promise<Awaited<ReturnType<AuthService['buildSession']>> | TwoFactorChallenge> {
    if (resolvePlatformRole(user) && user.twoFactorEnabledAt && this.twoFactor) {
      const { methods, preferred } = await this.twoFactor.loginMethods(user.id);
      return {
        requires2fa: true,
        challengeToken: this.jwtService.sign({ sub: user.id, purpose: TWO_FACTOR_CHALLENGE }, { expiresIn: CHALLENGE_TTL }),
        user: { name: user.name, email: user.email },
        methods,
        preferred,
      };
    }
    return this.buildSession(user, false);
  }

  /** Usuario del token de desafío (el que pasó el primer paso). */
  private async challengeUser(challengeToken: string): Promise<User> {
    let payload: { sub?: string; purpose?: string };
    try {
      payload = this.jwtService.verify(String(challengeToken ?? ''));
    } catch {
      throw new UnauthorizedException('La verificación expiró. Vuelve a iniciar sesión.');
    }
    if (payload?.purpose !== TWO_FACTOR_CHALLENGE || !payload.sub) throw new UnauthorizedException('Verificación inválida');
    if (!this.twoFactor) throw new UnauthorizedException('Verificación no disponible');
    return this.loadForSession(payload.sub);
  }

  /** Segundo paso con un código: app autenticadora, recuperación, correo, WhatsApp o SMS. */
  async completeTwoFactor(challengeToken: string, code: string, method?: LoginMethod) {
    const user = await this.challengeUser(challengeToken);
    await this.twoFactor!.verify(user.id, code, method);
    return this.buildSession(user, true);
  }

  /** Segundo paso con una llave de acceso. */
  async completeWithPasskey(challengeToken: string, response: AuthenticationResponseJSON) {
    const user = await this.challengeUser(challengeToken);
    await this.twoFactor!.verifyPasskey(user.id, response);
    return this.buildSession(user, true);
  }

  async passkeyChallengeOptions(challengeToken: string) {
    const user = await this.challengeUser(challengeToken);
    return this.twoFactor!.passkeyLoginOptions(user.id);
  }

  /** Envía el código por correo, WhatsApp o SMS durante el inicio de sesión. */
  async sendChallengeCode(challengeToken: string, channel: 'email' | 'whatsapp' | 'sms') {
    const user = await this.challengeUser(challengeToken);
    return this.twoFactor!.sendLoginCode(user.id, channel);
  }

  /** Sesión verificada nueva (p. ej. justo después de configurar la verificación en dos pasos). */
  async verifiedSession(userId: string) {
    return this.buildSession(await this.loadForSession(userId), true);
  }

  private async loadForSession(userId: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id: userId }, relations: { tenantRoles: { tenant: true } } });
    if (!user || !user.isActive) throw new UnauthorizedException('Usuario desactivado');
    return user;
  }

  private async buildSession(raw: SessionUser, mfa: boolean) {
    const grace = mfa ? { until: null, active: false } : await this.graceOf(raw as User);
    const user = AuthService.effective(raw, mfa, grace.active) as User & { twoFactorGrace?: boolean };
    const token = this.jwtService.sign({ sub: user.id, email: user.email, isSuperAdmin: user.isSuperAdmin, mfa });
    // Último ingreso (para el directorio de personas). No frena el inicio de sesión si falla.
    this.userRepo.update({ id: user.id }, { lastLoginAt: new Date() }).catch(() => undefined);

    const ownRoles = user.tenantRoles?.filter((tr) => tr.status === 'active' && tr.tenant && tr.tenant.isActive) || [];
    const activeRoles = await this.membershipsOf(user, ownRoles);
    const pendingInvites = user.tenantRoles?.filter((tr) => tr.status === 'pending' && tr.tenant && tr.tenant.isActive) || [];
    const twoFactor = this.twoFactorClaims(raw, mfa, grace);

    let redirectTo = '/';
    if (twoFactor.setupRequired) {
      redirectTo = '/seguridad/verificacion';
    } else if (resolvePlatformRole(user)) {
      redirectTo = '/admin';
    } else if (activeRoles.length > 0) {
      redirectTo = `/${activeRoles[0].tenant.slug}`;
    } else if (pendingInvites.length > 0) {
      // Has pending invites but no active tenants — go to a waiting state
      redirectTo = '/pending';
    }

    // Registro autoservicio sin terminar: lo lleva al asistente de configuración.
    if (user.needsOnboarding && !resolvePlatformRole(raw) && activeRoles.length === 0) {
      redirectTo = '/onboarding';
    }

    return {
      access_token: token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        isSuperAdmin: user.isSuperAdmin,
        ...platformClaims(user),
        twoFactor,
        needsPasswordSetup: user.needsPasswordSetup,
        needsOnboarding: user.needsOnboarding ?? false,
        tenantRoles: this.mapRoles(activeRoles),
        pendingInvites: this.mapInvites(pendingInvites),
      },
      redirectTo,
    };
  }

  /**
   * Estado de la verificación en dos pasos que ve el cliente. `graceUntil`: fecha límite para
   * configurarla mientras el plazo está vigente. `setupRequired`: el plazo venció (o es 0) y la
   * persona no puede usar el panel hasta configurarla.
   */
  private twoFactorClaims(user: Pick<SessionUser, 'isSuperAdmin' | 'platformRole' | 'twoFactorEnabledAt'>, mfa: boolean, grace: { until: Date | null; active: boolean }) {
    const required = !!resolvePlatformRole(user);
    const enabled = !!user.twoFactorEnabledAt;
    return {
      required,
      enabled,
      verified: mfa,
      setupRequired: required && !enabled && !grace.active,
      graceUntil: required && !enabled && grace.active ? grace.until!.toISOString() : null,
    };
  }

  private mapRoles(roles: Array<User['tenantRoles'][number] | VirtualMembership>) {
    return roles.map((tr) => ({
      tenantId: tr.tenantId,
      role: tr.role,
      ...('virtual' in tr && tr.virtual ? { virtual: true } : {}),
      tenant: {
        id: tr.tenant.id,
        name: tr.tenant.name,
        slug: tr.tenant.slug,
        iconPath: tr.tenant.iconPath,
        features: tr.tenant.features ?? null,
        planStatus: tr.tenant.planStatus ?? 'active',
        trialEndsAt: tr.tenant.trialEndsAt ?? null,
      },
    }));
  }

  private mapInvites(invites: User['tenantRoles']) {
    return invites.map((tr) => ({
      tenantId: tr.tenantId,
      role: tr.role,
      tenant: {
        id: tr.tenant.id,
        name: tr.tenant.name,
        slug: tr.tenant.slug,
        iconPath: tr.tenant.iconPath,
      },
    }));
  }

  /**
   * Verifica un JWT fuera del ciclo HTTP (p. ej. handshake de WebSocket) y
   * devuelve el mismo usuario que `JwtStrategy`, o `null` si no es válido.
   */
  async authenticateToken(token: string) {
    try {
      const payload = this.jwtService.verify(token);
      // Los tokens con propósito (desafío 2FA, invitaciones) no son sesiones.
      if (payload?.purpose) return null;
      return await this.validateToken(payload);
    } catch {
      return null;
    }
  }

  async validateToken(payload: any) {
    const found = await this.userRepo.findOne({
      where: { id: payload.sub },
      relations: {
        tenantRoles: { tenant: true },
      },
    });
    if (!found || !found.isActive) return null;

    // Auto-generate API token for existing users that don't have one
    if (!found.apiToken) {
      const { randomBytes } = await import('crypto');
      found.apiToken = randomBytes(32).toString('hex');
      await this.userRepo.save(found);
    }

    const mfa = payload?.mfa === true;
    const grace = mfa ? { until: null, active: false } : await this.graceOf(found);
    const user = AuthService.effective(found, mfa, grace.active);
    const ownRoles = user.tenantRoles?.filter((tr) => tr.status === 'active' && tr.tenant && tr.tenant.isActive) || [];
    const activeRoles = await this.membershipsOf(user, ownRoles);
    const pendingInvites = user.tenantRoles?.filter((tr) => tr.status === 'pending' && tr.tenant && tr.tenant.isActive) || [];

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      isSuperAdmin: user.isSuperAdmin,
      ...platformClaims(user),
      twoFactor: this.twoFactorClaims(found, mfa, grace),
      ...(user.twoFactorGrace ? { twoFactorGrace: true } : {}),
      needsPasswordSetup: user.needsPasswordSetup,
      needsOnboarding: user.needsOnboarding ?? false,
      avatarPath: user.avatarPath ?? null,
      apiToken: resolvePlatformRole(found) ? null : (user.apiToken ?? null),
      notificationPreferences: user.notificationPreferences ?? null,
      tenantRoles: this.mapRoles(activeRoles),
      pendingInvites: this.mapInvites(pendingInvites),
    };
  }
}
