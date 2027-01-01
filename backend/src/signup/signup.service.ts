import { assertCanBeMember } from '../common/platform-membership';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import * as bcrypt from 'bcrypt';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { MailService } from '../mail/mail.service';
import { Tenant } from '../tenants/tenant.entity';
import { TenantsService } from '../tenants/tenants.service';
import { User } from '../users/user.entity';
import { UserTenant } from '../users/user-tenant.entity';
import { TenantRole } from '../users/enums/tenant-role.enum';
import { TrialService } from '../trial/trial.service';
import { SignupRequest } from './signup-request.entity';
import {
  isDisposableEmail,
  normalizeEmail,
  normalizeName,
  pickSlug,
  validateOnboarding,
  validatePassword,
} from './signup.rules';

export const SIGNUP_CODE_TTL_MINUTES = 15;
export const SIGNUP_CODE_MAX_ATTEMPTS = 5;
export const SIGNUP_RESEND_SECONDS = 60;
/** Correos con código por solicitud antes de pedir que empiece de nuevo. */
export const SIGNUP_MAX_SENDS = 5;
/** Una solicitud vieja ya no admite reenvíos. */
const SIGNUP_RESEND_WINDOW_MS = 24 * 60 * 60 * 1000;

const INVALID_CODE = 'El código no es válido o expiró. Solicita uno nuevo.';

export interface StartSignupInput {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  /** Campo trampa: las personas lo dejan vacío, muchos bots lo llenan. */
  hp?: unknown;
}

@Injectable()
export class SignupService {
  private readonly logger = new Logger(SignupService.name);
  private readonly maxPerIpPerDay: number;
  /** Evita que un doble clic cree dos cuentas para la misma persona. */
  private readonly onboarding = new Set<string>();

  constructor(
    @InjectRepository(SignupRequest) private readonly requests: Repository<SignupRequest>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserTenant) private readonly memberships: Repository<UserTenant>,
    @InjectRepository(Tenant) private readonly tenantRepo: Repository<Tenant>,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    private readonly tenants: TenantsService,
    private readonly trial: TrialService,
    private readonly config: ConfigService,
  ) {
    const n = Number(this.config.get('SIGNUP_MAX_PER_IP_DAY'));
    this.maxPerIpPerDay = Number.isFinite(n) && n > 0 ? n : 8;
  }

  // ─── Utilidades ──────────────────────────────────────────

  private sent(resendInSeconds = SIGNUP_RESEND_SECONDS) {
    return { status: 'sent' as const, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES, resendInSeconds };
  }

  private hash(email: string, code: string): string {
    const secret = this.config.get<string>('JWT_SECRET', 'stratecast-super-secret-key');
    return createHmac('sha256', secret).update(`signup:${email}:${code}`).digest('hex');
  }

  private newCode(): string {
    return String(randomInt(0, 1_000_000)).padStart(6, '0');
  }

  private loginUrl(): string {
    return `${String(this.config.get('FRONTEND_URL', 'http://localhost:5173')).replace(/\/+$/, '')}/login`;
  }

  private findUserByEmail(email: string): Promise<User | null> {
    return this.users.createQueryBuilder('u').where('LOWER(u.email) = :email', { email }).getOne();
  }

  private latestOpen(email: string): Promise<SignupRequest | null> {
    return this.requests.findOne({ where: { email, consumedAt: IsNull(), method: 'email' }, order: { createdAt: 'DESC' } });
  }

  private latestAny(email: string): Promise<SignupRequest | null> {
    return this.requests.findOne({ where: { email }, order: { createdAt: 'DESC' } });
  }

  /** Tope de registros por red en 24 horas. Si falta la IP no se limita (no se puede medir). */
  private async assertIpAllowed(ip: string | null): Promise<void> {
    if (!ip) return;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const count = await this.requests.count({ where: { ip, createdAt: MoreThan(since) } });
    if (count >= this.maxPerIpPerDay) {
      throw new HttpException(
        'Hicimos demasiados registros desde esta red hoy. Escríbenos por WhatsApp y te ayudamos a empezar.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async withSession(email: string, redirectTo?: string) {
    const session = await this.auth.loginExistingUser(email);
    return redirectTo ? { ...session, redirectTo } : session;
  }

  // ─── Paso 1: correo y contraseña ─────────────────────────

  async start(input: StartSignupInput, ip: string | null) {
    const email = normalizeEmail(input.email);
    const name = normalizeName(input.name);
    const password = validatePassword(input.password, email);

    // Bot: respuesta idéntica a la normal, sin hacer nada.
    if (typeof input.hp === 'string' && input.hp.trim() !== '') return this.sent();

    if (isDisposableEmail(email)) {
      throw new BadRequestException('No aceptamos correos temporales. Usa tu correo de trabajo o uno personal.');
    }
    await this.assertIpAllowed(ip);

    // Un envío por minuto por correo, exista o no la cuenta.
    const latest = await this.latestAny(email);
    if (latest && Date.now() - latest.createdAt.getTime() < SIGNUP_RESEND_SECONDS * 1000) {
      // Mismo minuto: no se manda otro correo, pero se queda con lo último que escribió.
      if (latest.method === 'email' && !latest.consumedAt) {
        latest.name = name;
        latest.passwordHash = await bcrypt.hash(password, 10);
        await this.requests.save(latest);
      }
      const left = Math.ceil((SIGNUP_RESEND_SECONDS * 1000 - (Date.now() - latest.createdAt.getTime())) / 1000);
      return this.sent(left);
    }

    const existing = await this.findUserByEmail(email);
    if (existing) {
      // No se le dice a quien escribe que la cuenta existe: se le avisa al dueño del correo.
      await this.requests.save(
        this.requests.create({ email, name, expiresAt: new Date(), consumedAt: new Date(), ip, method: 'existing', attempts: 0, sendCount: 1 }),
      );
      await this.mail.sendSignupExistingAccount({ to: email, name: existing.name, loginUrl: this.loginUrl() });
      return this.sent();
    }

    // Una sola solicitud vigente por correo: la anterior deja de servir.
    await this.requests.update({ email, consumedAt: IsNull() }, { consumedAt: new Date() });

    const code = this.newCode();
    const request = await this.requests.save(
      this.requests.create({
        email,
        name,
        passwordHash: await bcrypt.hash(password, 10),
        codeHash: this.hash(email, code),
        attempts: 0,
        sendCount: 1,
        expiresAt: new Date(Date.now() + SIGNUP_CODE_TTL_MINUTES * 60 * 1000),
        lastSentAt: new Date(),
        consumedAt: null,
        ip,
        method: 'email',
      }),
    );

    try {
      await this.mail.sendSignupCode({ to: email, name, code, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES });
    } catch (err) {
      request.consumedAt = new Date();
      await this.requests.save(request);
      this.logger.error(`No se pudo enviar el código de registro a ${email}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('No pudimos enviarte el correo. Intenta de nuevo en unos minutos.');
    }
    return this.sent();
  }

  /**
   * Reenvía el código. La respuesta es siempre la misma (hay o no solicitud, exista o no la cuenta)
   * para que este endpoint no sirva para averiguar qué correos están registrados.
   */
  async resend(emailRaw: unknown) {
    const email = normalizeEmail(emailRaw);
    const open = await this.latestOpen(email);

    if (!open) {
      // Sin solicitud abierta: si el correo ya tiene cuenta se repite el aviso (con el mismo
      // intervalo mínimo); si no, no se hace nada.
      const existing = await this.findUserByEmail(email);
      const latest = await this.latestAny(email);
      const cooling = latest && Date.now() - latest.createdAt.getTime() < SIGNUP_RESEND_SECONDS * 1000;
      if (existing && !cooling) {
        await this.requests.save(
          this.requests.create({ email, name: existing.name, expiresAt: new Date(), consumedAt: new Date(), ip: null, method: 'existing', attempts: 0, sendCount: 1 }),
        );
        await this.mail.sendSignupExistingAccount({ to: email, name: existing.name, loginUrl: this.loginUrl() });
      }
      return this.sent();
    }

    if (Date.now() - open.createdAt.getTime() > SIGNUP_RESEND_WINDOW_MS || open.sendCount >= SIGNUP_MAX_SENDS) {
      throw new BadRequestException('Ya enviamos varios códigos. Empieza el registro de nuevo para recibir uno nuevo.');
    }
    if (open.lastSentAt && Date.now() - open.lastSentAt.getTime() < SIGNUP_RESEND_SECONDS * 1000) {
      const left = Math.ceil((SIGNUP_RESEND_SECONDS * 1000 - (Date.now() - open.lastSentAt.getTime())) / 1000);
      return this.sent(left);
    }

    const code = this.newCode();
    open.codeHash = this.hash(email, code);
    open.attempts = 0;
    open.sendCount += 1;
    open.expiresAt = new Date(Date.now() + SIGNUP_CODE_TTL_MINUTES * 60 * 1000);
    open.lastSentAt = new Date();
    await this.requests.save(open);

    try {
      await this.mail.sendSignupCode({ to: email, name: open.name, code, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES });
    } catch (err) {
      this.logger.error(`No se pudo reenviar el código de registro a ${email}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('No pudimos enviarte el correo. Intenta de nuevo en unos minutos.');
    }
    return this.sent();
  }

  // ─── Paso 2: código del correo ───────────────────────────

  /** Comprueba el código, crea el usuario y devuelve la sesión. La cuenta se crea al terminar el asistente. */
  async verify(emailRaw: unknown, codeRaw: unknown) {
    const email = normalizeEmail(emailRaw);
    const digits = String(codeRaw ?? '').replace(/\D/g, '');
    if (digits.length !== 6) throw new BadRequestException('El código debe tener 6 dígitos');

    const request = await this.latestOpen(email);
    if (!request || !request.codeHash || request.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException(INVALID_CODE);
    }
    if (request.attempts >= SIGNUP_CODE_MAX_ATTEMPTS) {
      throw new BadRequestException('Superaste el número de intentos. Solicita un código nuevo.');
    }

    const expected = Buffer.from(request.codeHash, 'hex');
    const actual = Buffer.from(this.hash(email, digits), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      request.attempts += 1;
      await this.requests.save(request);
      const left = SIGNUP_CODE_MAX_ATTEMPTS - request.attempts;
      throw new BadRequestException(
        left > 0
          ? `Código incorrecto. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}.`
          : 'Superaste el número de intentos. Solicita un código nuevo.',
      );
    }

    request.consumedAt = new Date();
    await this.requests.save(request);

    // Carrera: alguien creó la cuenta mientras tanto (invitación, Google...).
    if (await this.findUserByEmail(email)) {
      throw new ConflictException('Este correo ya tiene una cuenta. Inicia sesión.');
    }

    await this.users.save(
      this.users.create({
        name: request.name,
        email,
        password: request.passwordHash ?? '',
        isActive: true,
        needsPasswordSetup: false,
        needsOnboarding: true,
      }),
    );
    return this.withSession(email, '/onboarding');
  }

  /** Registro con Google: el correo ya viene verificado, así que no hay código. */
  async startWithGoogle(credential: unknown, ip: string | null) {
    if (typeof credential !== 'string' || !credential) throw new UnauthorizedException('Token de Google inválido');
    const profile = await this.auth.fetchGoogleProfile(credential);

    // Si ya existe, es un inicio de sesión: el token de Google demuestra que es el dueño.
    if (await this.findUserByEmail(profile.email)) {
      return this.auth.loginExistingUser(profile.email, profile.picture);
    }
    if (isDisposableEmail(profile.email)) {
      throw new BadRequestException('No aceptamos correos temporales. Usa tu correo de trabajo o uno personal.');
    }
    await this.assertIpAllowed(ip);

    await this.users.save(
      this.users.create({
        name: profile.name.slice(0, 100),
        email: profile.email,
        // Contraseña aleatoria que nadie conoce: entra con Google o restablece su contraseña.
        password: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
        avatarPath: profile.picture,
        isActive: true,
        needsPasswordSetup: false,
        needsOnboarding: true,
      }),
    );
    await this.requests.save(
      this.requests.create({
        email: profile.email, name: profile.name.slice(0, 100), expiresAt: new Date(), consumedAt: new Date(), ip,
        method: 'google', attempts: 0, sendCount: 0,
      }),
    );
    return this.withSession(profile.email, '/onboarding');
  }

  // ─── Paso 3: asistente (empresa, equipo, WhatsApp) ───────

  /** Crea la cuenta con el nombre de la empresa, y arranca la prueba. */
  async completeOnboarding(userId: string, body: Record<string, unknown>) {
    const input = validateOnboarding(body);

    const user = await this.users.findOne({ where: { id: userId } });
    if (!user || !user.isActive) throw new UnauthorizedException();
    if (!user.needsOnboarding) throw new ConflictException('Tu cuenta ya está configurada');
    assertCanBeMember(user);
    if (this.onboarding.has(userId)) throw new ConflictException('Estamos creando tu cuenta, un momento');

    if (await this.trial.phoneInUse(input.phone.e164)) {
      throw new ConflictException('Este número de WhatsApp ya tiene una prueba gratis. Escríbenos y te ayudamos a continuar.');
    }

    this.onboarding.add(userId);
    let tenant: Tenant | null = null;
    try {
      const slug = await pickSlug(input.companyName, async (s) => !!(await this.tenantRepo.findOne({ where: { slug: s }, withDeleted: true })));
      tenant = await this.tenants.create({ name: input.companyName, slug, maxAgents: this.trial.config.maxAgents }, null);
      await this.memberships.save(
        this.memberships.create({ userId, tenantId: tenant.id, role: TenantRole.OWNER, status: 'active' }),
      );
      await this.trial.begin({
        tenantId: tenant.id,
        ownerUserId: userId,
        profile: {
          companyName: input.companyName,
          teamSize: input.teamSize,
          role: input.role,
          website: input.website,
          phone: input.phone.e164,
          source: input.source,
        },
      });
      // Solo esa columna: guardar la entidad completa arrastraría `tenantRoles` (carga eager, aún
      // vacía) y TypeORM entendería que hay que quitarle sus cuentas, borrando la recién creada.
      await this.users.update(userId, { needsOnboarding: false });
    } catch (err) {
      if (tenant) await this.tenants.remove(tenant.id).catch(() => undefined);
      throw err;
    } finally {
      this.onboarding.delete(userId);
    }
    return this.withSession(user.email);
  }

  // ─── Mantenimiento ───────────────────────────────────────

  /** Borra intentos de registro de más de 30 días (guardan un hash de contraseña). */
  @Cron('0 3 * * *', { name: 'signup-requests-cleanup' })
  async cleanup(): Promise<void> {
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await this.requests.delete({ createdAt: LessThan(cutoff) });
    if (result.affected) this.logger.log(`Solicitudes de registro antiguas eliminadas: ${result.affected}`);
  }
}
