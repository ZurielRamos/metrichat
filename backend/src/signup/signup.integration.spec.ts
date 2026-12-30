/**
 * Flujo completo del registro con prueba gratis sobre un PostgreSQL real. Se omite sin base de pruebas.
 *
 *   docker run -d --rm --name trialtest-pg -e POSTGRES_PASSWORD=trialtest -e POSTGRES_DB=trialtest -p 127.0.0.1:55444:5432 postgres:16-alpine
 *   TEST_DATABASE_URL=postgres://postgres:trialtest@127.0.0.1:55444/trialtest npx jest signup.integration
 *
 * Borra y recrea el esquema: se niega a correr si el nombre de la base no contiene «test».
 */
import 'reflect-metadata';
jest.mock('../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));

import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { DataSource, IsNull } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { AuthService } from '../auth/auth.service';
import { BillingService } from '../billing/billing.service';
import { CreditBalance, CreditCost, CreditPlan, CreditTransaction, TenantCreditCost } from '../billing/entities';
import { Inbox } from '../chats/inbox.entity';
import { Tenant } from '../tenants/tenant.entity';
import { TenantsService } from '../tenants/tenants.service';
import { CustomField } from '../records/custom-field.entity';
import { ConversionEvent } from '../conversions/conversion-event.entity';
import { User } from '../users/user.entity';
import { UserTenant } from '../users/user-tenant.entity';
import { TenantTrial } from '../trial/tenant-trial.entity';
import { TrialService } from '../trial/trial.service';
import { SignupRequest } from './signup-request.entity';
import { SignupService } from './signup.service';

const suite = testDbEnabled ? describe : describe.skip;

const rejects = async (p: Promise<unknown>): Promise<any> => {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
};

suite('Registro con prueba gratis (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let sentCodes: { to: string; code: string }[];
  let existingNotices: string[];
  let mail: { sendSignupCode: jest.Mock; sendSignupExistingAccount: jest.Mock };
  let auth: AuthService;
  let trial: TrialService;
  let billing: BillingService;
  let signup: SignupService;

  const build = (env: Record<string, string> = {}) => {
    const config = new ConfigService({ JWT_SECRET: 'test-secret', FRONTEND_URL: 'https://crm.test', TRIAL_CREDITS: '300', ...env });
    const userRepo = ds.getRepository(User);
    auth = new AuthService(new JwtService({ secret: 'test-secret' }), config, userRepo);
    billing = new BillingService(
      ds.getRepository(CreditPlan), ds.getRepository(CreditBalance), ds.getRepository(CreditTransaction),
      ds.getRepository(CreditCost), ds.getRepository(TenantCreditCost), ds,
    );
    trial = new TrialService(ds.getRepository(Tenant), ds.getRepository(TenantTrial), ds.getRepository(Inbox), billing, config);
    const tenants = new TenantsService(
      ds.getRepository(Tenant), ds.getRepository(UserTenant), ds.getRepository(CustomField), ds.getRepository(ConversionEvent),
    );
    return new SignupService(
      ds.getRepository(SignupRequest), userRepo, ds.getRepository(UserTenant), ds.getRepository(Tenant),
      auth, mail as any, tenants, trial, config,
    );
  };

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    // Esquema limpio entre pruebas: cada una cuenta su propia historia.
    await ds.query(
      'TRUNCATE TABLE signup_requests, tenant_trials, user_tenants, credit_buckets, credit_types, credit_transactions, credit_balances, credit_plans, inboxes, conversion_events, custom_fields, users, tenants RESTART IDENTITY CASCADE',
    );
    sentCodes = [];
    existingNotices = [];
    mail = {
      sendSignupCode: jest.fn(async (p: { to: string; code: string }) => void sentCodes.push({ to: p.to, code: p.code })),
      sendSignupExistingAccount: jest.fn(async (p: { to: string }) => void existingNotices.push(p.to)),
    };
    signup = build();
    await billing.onModuleInit(); // conceptos de crédito del sistema
  });

  const lastCode = () => sentCodes[sentCodes.length - 1].code;
  const onboardingBody = (over: Record<string, unknown> = {}) => ({
    companyName: 'Clínica Lumen', teamSize: '3-4', role: 'owner', website: 'clinicalumen.co', phoneCountry: '57', phone: '320 319 1584', ...over,
  });
  /** Registra y verifica a una persona; devuelve su id. */
  async function registered(email = 'ana@empresa.co', password = 'una-clave-larga') {
    await signup.start({ name: 'Ana Pérez', email, password }, '1.1.1.1');
    const session = await signup.verify(email, sentCodes[sentCodes.length - 1].code);
    return { session, userId: (session as any).user.id as string };
  }

  describe('paso 1: correo y contraseña', () => {
    it('envía un código de 6 dígitos y no crea ni usuario ni cuenta todavía', async () => {
      const res = await signup.start({ name: 'Ana Pérez', email: 'ANA@Empresa.co', password: 'una-clave-larga' }, '1.1.1.1');
      expect(res).toMatchObject({ status: 'sent', expiresInMinutes: 15 });
      expect(sentCodes).toHaveLength(1);
      expect(sentCodes[0].to).toBe('ana@empresa.co');
      expect(sentCodes[0].code).toMatch(/^\d{6}$/);
      expect(await ds.getRepository(User).count()).toBe(0);
      expect(await ds.getRepository(Tenant).count()).toBe(0);
    });

    it('no guarda la contraseña ni el código en claro', async () => {
      await signup.start({ name: 'Ana Pérez', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      const row = await ds.getRepository(SignupRequest).findOneByOrFail({ email: 'ana@empresa.co' });
      expect(row.passwordHash).not.toContain('una-clave-larga');
      expect(await bcrypt.compare('una-clave-larga', row.passwordHash!)).toBe(true);
      expect(row.codeHash).not.toContain(lastCode());
      expect(row.codeHash).toHaveLength(64);
    });

    it('rechaza correos temporales, contraseñas cortas y nombres vacíos', async () => {
      expect((await rejects(signup.start({ name: 'Ana', email: 'x@mailinator.com', password: 'una-clave-larga' }, null))).message).toMatch(/temporales/);
      expect((await rejects(signup.start({ name: 'Ana', email: 'x@empresa.co', password: 'corta' }, null))).message).toMatch(/8 caracteres/);
      expect(await rejects(signup.start({ name: '', email: 'x@empresa.co', password: 'una-clave-larga' }, null))).toBeTruthy();
      expect(sentCodes).toHaveLength(0);
    });

    it('un bot que llena el campo trampa recibe la respuesta normal pero no se envía nada', async () => {
      const res = await signup.start({ name: 'Bot', email: 'bot@empresa.co', password: 'una-clave-larga', hp: 'http://spam' }, null);
      expect(res.status).toBe('sent');
      expect(sentCodes).toHaveLength(0);
      expect(await ds.getRepository(SignupRequest).count()).toBe(0);
    });

    it('un correo que ya tiene cuenta recibe un aviso, no un código, y la respuesta es idéntica', async () => {
      await registered('ana@empresa.co');
      sentCodes.length = 0;
      // Pasó más de un minuto desde el registro anterior (si no, solo aplica la espera).
      await ds.query("UPDATE signup_requests SET created_at = now() - interval '2 minutes'");
      const res = await signup.start({ name: 'Otra Persona', email: 'ana@empresa.co', password: 'otra-clave-larga' }, '2.2.2.2');
      expect(res).toMatchObject({ status: 'sent', expiresInMinutes: 15 });
      expect(sentCodes).toHaveLength(0);
      expect(existingNotices).toEqual(['ana@empresa.co']);
    });

    it('dentro del primer minuto no reenvía, pero conserva la contraseña más reciente', async () => {
      await signup.start({ name: 'Ana Pérez', email: 'ana@empresa.co', password: 'clave-con-error' }, null);
      const again = await signup.start({ name: 'Ana Pérez', email: 'ana@empresa.co', password: 'clave-corregida' }, null);
      expect(sentCodes).toHaveLength(1);
      expect(again.resendInSeconds).toBeGreaterThan(0);
      await signup.verify('ana@empresa.co', lastCode());
      const user = await ds.getRepository(User).findOneOrFail({ where: { email: 'ana@empresa.co' }, select: { id: true, password: true } });
      expect(await bcrypt.compare('clave-corregida', user.password)).toBe(true);
    });

    it('limita los registros por red y por día', async () => {
      const limited = build({ SIGNUP_MAX_PER_IP_DAY: '2' });
      await limited.start({ name: 'Ana', email: 'a1@empresa.co', password: 'una-clave-larga' }, '9.9.9.9');
      await limited.start({ name: 'Ana', email: 'a2@empresa.co', password: 'una-clave-larga' }, '9.9.9.9');
      const err = await rejects(limited.start({ name: 'Ana', email: 'a3@empresa.co', password: 'una-clave-larga' }, '9.9.9.9'));
      expect(err.getStatus()).toBe(429);
      // Otra red no se ve afectada.
      await expect(limited.start({ name: 'Ana', email: 'a4@empresa.co', password: 'una-clave-larga' }, '8.8.8.8')).resolves.toMatchObject({ status: 'sent' });
    });

    it('si el correo no sale, lo dice y no deja una solicitud abierta', async () => {
      mail.sendSignupCode.mockRejectedValueOnce(new Error('SMTP caído'));
      const err = await rejects(signup.start({ name: 'Ana', email: 'ana@empresa.co', password: 'una-clave-larga' }, null));
      expect(err.getStatus()).toBe(503);
      const open = await ds.getRepository(SignupRequest).count({ where: { email: 'ana@empresa.co', consumedAt: IsNull() } });
      expect(open).toBe(0);
    });
  });

  describe('paso 2: código del correo', () => {
    it('con el código correcto crea el usuario, inicia sesión y manda a /onboarding', async () => {
      await signup.start({ name: 'Ana Pérez', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      const session: any = await signup.verify('ana@empresa.co', lastCode());
      expect(session.redirectTo).toBe('/onboarding');
      expect(session.access_token).toEqual(expect.any(String));
      expect(session.user).toMatchObject({ email: 'ana@empresa.co', name: 'Ana Pérez', needsOnboarding: true, tenantRoles: [] });
      expect(await ds.getRepository(Tenant).count()).toBe(0);
    });

    it('la contraseña elegida sirve para iniciar sesión, y el login lo devuelve a /onboarding', async () => {
      await registered('ana@empresa.co', 'una-clave-larga');
      const login: any = await auth.login('ana@empresa.co', 'una-clave-larga');
      expect(login.redirectTo).toBe('/onboarding');
      expect(login.user.needsOnboarding).toBe(true);
    });

    it('un código incorrecto cuenta intentos y a los 5 se bloquea, incluso el correcto', async () => {
      await signup.start({ name: 'Ana', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      const good = lastCode();
      const wrong = good === '000000' ? '111111' : '000000';
      for (let i = 1; i <= 4; i++) {
        expect((await rejects(signup.verify('ana@empresa.co', wrong))).message).toMatch(/incorrecto/i);
      }
      expect((await rejects(signup.verify('ana@empresa.co', wrong))).message).toMatch(/Superaste/);
      expect((await rejects(signup.verify('ana@empresa.co', good))).message).toMatch(/Superaste/);
      expect(await ds.getRepository(User).count()).toBe(0);
    });

    it('un código solo sirve una vez', async () => {
      await signup.start({ name: 'Ana', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      const code = lastCode();
      await signup.verify('ana@empresa.co', code);
      expect(await rejects(signup.verify('ana@empresa.co', code))).toBeTruthy();
      expect(await ds.getRepository(User).count()).toBe(1);
    });

    it('un código vencido no sirve', async () => {
      await signup.start({ name: 'Ana', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      await ds.query("UPDATE signup_requests SET expires_at = now() - interval '1 minute'");
      expect((await rejects(signup.verify('ana@empresa.co', lastCode()))).message).toMatch(/expiró/);
    });

    it('rechaza códigos mal formados y correos sin solicitud', async () => {
      expect((await rejects(signup.verify('ana@empresa.co', '12'))).message).toMatch(/6 dígitos/);
      expect((await rejects(signup.verify('nadie@empresa.co', '123456'))).message).toMatch(/expiró/);
    });

    it('reenviar da un código nuevo e invalida el anterior, y respeta el minuto de espera', async () => {
      await signup.start({ name: 'Ana', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      const first = lastCode();
      const early = await signup.resend('ana@empresa.co');
      expect(early.resendInSeconds).toBeGreaterThan(0);
      expect(sentCodes).toHaveLength(1);

      await ds.query("UPDATE signup_requests SET last_sent_at = now() - interval '2 minutes'");
      await signup.resend('ana@empresa.co');
      expect(sentCodes).toHaveLength(2);
      const second = lastCode();
      if (second !== first) {
        expect(await rejects(signup.verify('ana@empresa.co', first))).toBeTruthy();
      }
      await expect(signup.verify('ana@empresa.co', second)).resolves.toMatchObject({ redirectTo: '/onboarding' });
    });

    it('el reenvío tiene tope de correos por solicitud', async () => {
      await signup.start({ name: 'Ana', email: 'ana@empresa.co', password: 'una-clave-larga' }, null);
      for (let i = 0; i < 4; i++) {
        await ds.query("UPDATE signup_requests SET last_sent_at = now() - interval '2 minutes'");
        await signup.resend('ana@empresa.co');
      }
      await ds.query("UPDATE signup_requests SET last_sent_at = now() - interval '2 minutes'");
      expect((await rejects(signup.resend('ana@empresa.co'))).message).toMatch(/varios códigos/);
    });

    it('reenviar para un correo desconocido responde igual y no envía nada', async () => {
      await expect(signup.resend('nadie@empresa.co')).resolves.toMatchObject({ status: 'sent' });
      expect(sentCodes).toHaveLength(0);
      expect(existingNotices).toHaveLength(0);
    });
  });

  describe('registro con Google', () => {
    it('crea el usuario ya verificado y lo manda a /onboarding', async () => {
      jest.spyOn(auth, 'fetchGoogleProfile').mockResolvedValue({ email: 'luz@empresa.co', name: 'Luz Mora', picture: 'https://x/y.png' });
      const session: any = await signup.startWithGoogle('token', '3.3.3.3');
      expect(session.redirectTo).toBe('/onboarding');
      expect(session.user).toMatchObject({ email: 'luz@empresa.co', needsOnboarding: true });
      expect(sentCodes).toHaveLength(0);
    });

    it('si el correo ya existe, inicia sesión en lugar de duplicar', async () => {
      const { userId } = await registered('luz@empresa.co');
      jest.spyOn(auth, 'fetchGoogleProfile').mockResolvedValue({ email: 'luz@empresa.co', name: 'Luz', picture: undefined });
      const session: any = await signup.startWithGoogle('token', '3.3.3.3');
      expect(session.user.id).toBe(userId);
      expect(await ds.getRepository(User).count()).toBe(1);
    });

    it('rechaza correos temporales', async () => {
      jest.spyOn(auth, 'fetchGoogleProfile').mockResolvedValue({ email: 'x@mailinator.com', name: 'X', picture: undefined });
      expect((await rejects(signup.startWithGoogle('token', null))).message).toMatch(/temporales/);
    });
  });

  describe('paso 3: asistente (empresa, equipo, WhatsApp)', () => {
    it('crea la cuenta con el nombre de la empresa, a la persona como propietaria, y arranca la prueba', async () => {
      const { userId } = await registered();
      const session: any = await signup.completeOnboarding(userId, onboardingBody({ source: { utm_source: 'meta' } }));

      expect(session.redirectTo).toBe('/clinica-lumen');
      expect(session.user.needsOnboarding).toBe(false);
      expect(session.user.tenantRoles).toHaveLength(1);
      expect(session.user.tenantRoles[0]).toMatchObject({
        role: 'owner',
        tenant: { name: 'Clínica Lumen', slug: 'clinica-lumen', planStatus: 'trial' },
      });

      const tenant = await ds.getRepository(Tenant).findOneByOrFail({ slug: 'clinica-lumen' });
      expect(tenant.name).toBe('Clínica Lumen');
      expect(tenant.planStatus).toBe('trial');
      expect(tenant.maxAgents).toBe(1);
      expect(tenant.features).toBeNull(); // todas las cuentas tienen todos los módulos
      // Hasta que conecte un canal tiene la ventana de 14 días.
      const days = (tenant.trialEndsAt!.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(13.9);
      expect(days).toBeLessThan(14.1);

      const record = await ds.getRepository(TenantTrial).findOneByOrFail({ tenantId: tenant.id });
      expect(record).toMatchObject({
        companyName: 'Clínica Lumen', teamSize: '3-4', ownerRole: 'owner', phone: '+573203191584',
        website: 'https://clinicalumen.co/', phoneVerified: false, activatedAt: null, creditsGranted: 300,
        source: { utm_source: 'meta' },
      });
      expect(record.ownerUserId).toBe(userId);

      const membership = await ds.getRepository(UserTenant).findOneByOrFail({ userId, tenantId: tenant.id });
      expect(membership).toMatchObject({ role: 'owner', status: 'active' });
      // Regresión: guardar al usuario no debe borrar la membresía recién creada.
      expect(await ds.getRepository(UserTenant).count({ where: { userId } })).toBe(1);
      expect((await ds.getRepository(User).findOneByOrFail({ id: userId })).needsOnboarding).toBe(false);
    });

    it('regala los créditos de la prueba una sola vez, en un plan prepago sin renovación', async () => {
      const { userId } = await registered();
      await signup.completeOnboarding(userId, onboardingBody());
      const tenant = await ds.getRepository(Tenant).findOneByOrFail({ slug: 'clinica-lumen' });

      const plan = await ds.getRepository(CreditPlan).findOneByOrFail({ tenantId: tenant.id });
      expect(plan.type).toBe('prepaid');
      expect((await billing.getBalance(tenant.id)).available).toBe(300);
      const txs = await ds.getRepository(CreditTransaction).find({ where: { tenantId: tenant.id } });
      expect(txs).toHaveLength(1);
      expect(txs[0]).toMatchObject({ type: 'grant', source: 'trial_grant', amount: 300 });

      // Aunque algo vuelva a pedirlo, no se duplica.
      await billing.grantTrialCredits(tenant.id, 300);
      expect((await billing.getBalance(tenant.id)).available).toBe(300);
    });

    it('un mismo WhatsApp no puede abrir una segunda prueba, y la segunda persona no se queda con una cuenta a medias', async () => {
      const first = await registered('ana@empresa.co');
      await signup.completeOnboarding(first.userId, onboardingBody());

      const second = await registered('luis@otra.co');
      const err = await rejects(signup.completeOnboarding(second.userId, onboardingBody({ companyName: 'Otra Empresa', phone: '+57 (320) 319-1584' })));
      expect(err.getStatus()).toBe(409);
      expect(err.message).toMatch(/ya tiene una prueba/);
      expect(await ds.getRepository(Tenant).count()).toBe(1);
      expect((await ds.getRepository(User).findOneByOrFail({ email: 'luis@otra.co' })).needsOnboarding).toBe(true);
    });

    it('configurar dos veces no crea una segunda cuenta', async () => {
      const { userId } = await registered();
      await signup.completeOnboarding(userId, onboardingBody());
      const err = await rejects(signup.completeOnboarding(userId, onboardingBody({ phone: '321 000 1111' })));
      expect(err.getStatus()).toBe(409);
      expect(await ds.getRepository(Tenant).count()).toBe(1);
    });

    it('dos empresas con el mismo nombre reciben direcciones distintas, y una ruta reservada no se usa', async () => {
      const a = await registered('a@empresa.co');
      const b = await registered('b@empresa.co');
      const c = await registered('c@empresa.co');
      const sa: any = await signup.completeOnboarding(a.userId, onboardingBody({ companyName: 'Mi Tienda', phone: '320 111 1111' }));
      const sb: any = await signup.completeOnboarding(b.userId, onboardingBody({ companyName: 'Mi Tienda', phone: '320 222 2222' }));
      const sc: any = await signup.completeOnboarding(c.userId, onboardingBody({ companyName: 'Login', phone: '320 333 3333' }));
      expect(sa.redirectTo).toBe('/mi-tienda');
      expect(sb.redirectTo).toBe('/mi-tienda-2');
      expect(sc.redirectTo).toBe('/login-2');
    });

    it('rechaza datos incompletos sin crear nada', async () => {
      const { userId } = await registered();
      expect((await rejects(signup.completeOnboarding(userId, onboardingBody({ companyName: '' })))).message).toMatch(/nombre de tu empresa/);
      expect((await rejects(signup.completeOnboarding(userId, onboardingBody({ phone: '123' })))).message).toMatch(/celular/);
      expect(await ds.getRepository(Tenant).count()).toBe(0);
    });

    it('un usuario que no es de registro autoservicio no puede usar el asistente', async () => {
      const { userId } = await registered();
      await ds.getRepository(User).update(userId, { needsOnboarding: false });
      expect((await rejects(signup.completeOnboarding(userId, onboardingBody()))).getStatus()).toBe(409);
    });
  });

  describe('la prueba en marcha', () => {
    async function trialTenant() {
      const { userId } = await registered();
      await signup.completeOnboarding(userId, onboardingBody());
      return ds.getRepository(Tenant).findOneByOrFail({ slug: 'clinica-lumen' });
    }

    it('los días no corren hasta conectar el primer canal; al conectarlo arrancan los 7 días', async () => {
      const tenant = await trialTenant();
      let status = await trial.getStatus(tenant.id);
      expect(status).toMatchObject({ isTrial: true, planStatus: 'trial', clock: 'waiting_channel', creditsAvailable: 300 });
      expect(status.activatedAt).toBeNull();

      await ds.getRepository(Inbox).save(ds.getRepository(Inbox).create({
        tenantId: tenant.id, name: 'WhatsApp principal', channel: 'whatsapp', status: 'active',
      } as any));
      status = await trial.getStatus(tenant.id);
      expect(status.clock).toBe('running');
      expect(status.activatedAt).not.toBeNull();
      expect(status.daysLeft).toBe(7);
      const after = await ds.getRepository(Tenant).findOneByOrFail({ id: tenant.id });
      expect((after.trialEndsAt!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 1);
    });

    it('un canal desconectado no arranca el reloj', async () => {
      const tenant = await trialTenant();
      await ds.getRepository(Inbox).save(ds.getRepository(Inbox).create({
        tenantId: tenant.id, name: 'WhatsApp', channel: 'whatsapp', status: 'disconnected',
      } as any));
      expect((await trial.getStatus(tenant.id)).clock).toBe('waiting_channel');
    });

    it('al vencer, la cuenta queda en "expired" y los créditos que sobraban vencen', async () => {
      const tenant = await trialTenant();
      await ds.getRepository(Tenant).update(tenant.id, { trialEndsAt: new Date(Date.now() - 1000) });
      await trial.processTrials();

      const after = await ds.getRepository(Tenant).findOneByOrFail({ id: tenant.id });
      expect(after.planStatus).toBe('expired');
      expect((await billing.getBalance(tenant.id)).available).toBe(0);
      const expired = await ds.getRepository(CreditTransaction).findOneByOrFail({ tenantId: tenant.id, source: 'trial_expired' });
      expect(expired).toMatchObject({ type: 'expire', amount: -300 });
      expect(await trial.getStatus(tenant.id)).toMatchObject({ planStatus: 'expired', clock: 'ended', daysLeft: 0, creditsAvailable: 0 });
      expect((await ds.getRepository(TenantTrial).findOneByOrFail({ tenantId: tenant.id })).expiredAt).not.toBeNull();
    });

    it('vencer dos veces no rompe nada ni resta créditos otra vez', async () => {
      const tenant = await trialTenant();
      await ds.getRepository(Tenant).update(tenant.id, { trialEndsAt: new Date(Date.now() - 1000) });
      await trial.processTrials();
      await trial.processTrials();
      const txs = await ds.getRepository(CreditTransaction).count({ where: { tenantId: tenant.id, source: 'trial_expired' } });
      expect(txs).toBe(1);
    });

    it('un canal conectado después de que la prueba venció no la revive', async () => {
      const tenant = await trialTenant();
      await ds.getRepository(Tenant).update(tenant.id, { trialEndsAt: new Date(Date.now() - 1000) });
      await ds.getRepository(Inbox).save(ds.getRepository(Inbox).create({
        tenantId: tenant.id, name: 'WhatsApp', channel: 'whatsapp', status: 'active',
      } as any));
      await trial.processTrials();
      expect((await trial.getStatus(tenant.id)).planStatus).toBe('expired');
    });

    it('límites de campaña durante la prueba', async () => {
      const tenant = await trialTenant();
      await expect(trial.assertCampaignAllowed(tenant.id, 'whatsapp', 10)).resolves.toBeUndefined();
      expect((await rejects(trial.assertCampaignAllowed(tenant.id, 'whatsapp', 11))).message).toMatch(/10 contactos/);
      expect((await rejects(trial.assertCampaignAllowed(tenant.id, 'sms', 1))).message).toMatch(/no está disponible/);
      expect((await rejects(trial.assertCampaignAllowed(tenant.id, 'llamada', 1))).getResponse()).toMatchObject({ code: 'TRIAL_LIMIT' });
    });

    it('una prueba vencida no puede enviar campañas', async () => {
      const tenant = await trialTenant();
      await trial.expire(tenant.id);
      expect((await rejects(trial.assertCampaignAllowed(tenant.id, 'whatsapp', 1))).getResponse()).toMatchObject({ code: 'TRIAL_EXPIRED' });
    });

    it('una cuenta normal no tiene ninguna restricción', async () => {
      const normal = await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Cliente', slug: 'cliente' }));
      expect(normal.planStatus).toBe('active');
      await expect(trial.assertCampaignAllowed(normal.id, 'sms', 100000)).resolves.toBeUndefined();
      expect(await trial.getStatus(normal.id)).toMatchObject({ isTrial: false, planStatus: 'active' });
    });

    it('el superadmin puede regalar días y créditos, incluso a una prueba vencida', async () => {
      const tenant = await trialTenant();
      await trial.expire(tenant.id);
      const status = await trial.extend(tenant.id, 5, 100);
      expect(status).toMatchObject({ planStatus: 'trial', creditsAvailable: 100 });
      expect(status.daysLeft).toBe(5);
      expect((await rejects(trial.extend(tenant.id, 0))).message).toMatch(/Agrega días, créditos o ambos/);
      expect((await rejects(trial.extend(tenant.id, 61))).message).toMatch(/entre 0 y 60/);
    });

    it('al contratar un plan se levantan los límites', async () => {
      const tenant = await trialTenant();
      const status = await trial.convert(tenant.id);
      expect(status).toMatchObject({ isTrial: false, planStatus: 'active' });
      await expect(trial.assertCampaignAllowed(tenant.id, 'sms', 5000)).resolves.toBeUndefined();
      const after = await ds.getRepository(Tenant).findOneByOrFail({ id: tenant.id });
      expect(after).toMatchObject({ planStatus: 'active', trialEndsAt: null });
    });
  });

  describe('el usuario autenticado lleva el estado de la prueba (lo que lee el guard)', () => {
    it('validateToken expone planStatus y trialEndsAt de cada cuenta', async () => {
      const { userId } = await registered();
      await signup.completeOnboarding(userId, onboardingBody());
      const user: any = await auth.validateToken({ sub: userId });
      expect(user.tenantRoles[0].tenant).toMatchObject({ slug: 'clinica-lumen', planStatus: 'trial' });
      expect(new Date(user.tenantRoles[0].tenant.trialEndsAt).getTime()).toBeGreaterThan(Date.now());
      expect(user.needsOnboarding).toBe(false);
    });
  });
});
