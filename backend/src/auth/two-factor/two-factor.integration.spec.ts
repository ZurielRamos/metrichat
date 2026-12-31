/**
 * Verificación en dos pasos (todos los métodos) sobre un PostgreSQL real.
 *   TEST_DATABASE_URL=postgres://postgres:t@127.0.0.1:55447/trialtest npx jest two-factor.integration
 */
import 'reflect-metadata';
jest.mock('../../etl/file-store.service', () => ({ FileStoreService: class FileStoreService {} }));
jest.mock('../../etl/etl.service', () => ({ EtlService: class EtlService {} }));
jest.mock('../../media/media-storage.service', () => ({ MediaStorageService: class MediaStorageService {} }));
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../../testing/test-db';
import { Tenant } from '../../tenants/tenant.entity';
import { User } from '../../users/user.entity';
import { UserTenant } from '../../users/user-tenant.entity';
import { AuthService } from '../auth.service';
import { PlatformAccessService } from '../platform-access.service';
import { OtpChannelsService } from './otp-channels.service';
import { PasskeysService } from './passkeys.service';
import { TestAuthenticator } from './test-authenticator';
import { TwoFactorMethodsService } from './two-factor-methods.service';
import { TwoFactorCode, UserMfaMethod } from './two-factor.entity';
import { TwoFactorService } from './two-factor.service';
import { base32Decode, hotp, stepAt } from './totp';
import { blockedByTwoFactorGrace, hasPlatformPermission } from '../platform-permissions';
import { SuperAdminGuard } from '../super-admin.guard';
import { UsersService } from '../../users/users.service';

const suite = testDbEnabled ? describe : describe.skip;
const PASSWORD = 'Clave-segura-123';
const ORIGIN = 'http://localhost:5173';

suite('Verificación en dos pasos (PostgreSQL real)', () => {
  let db: TestDb;
  let ds: DataSource;
  let jwt: JwtService;
  let auth: AuthService;
  let twoFactor: TwoFactorService;
  let methods: TwoFactorMethodsService;
  let mail: { sendTwoFactorNotice: jest.Mock; sendTwoFactorCode: jest.Mock };
  /** Labsmobile simulado (mismo contrato que `SmsService.sendSms`). */
  let sms: { sendSms: jest.Mock };
  let tenantId: string;
  let env: Record<string, string>;
  const realFetch = global.fetch;

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
  });
  afterAll(async () => {
    global.fetch = realFetch;
    await db.close();
  });

  const build = () => {
    const config = new ConfigService(env);
    const otp = new OtpChannelsService(ds.getRepository(TwoFactorCode), config, mail as any, sms as any);
    const passkeys = new PasskeysService(ds.getRepository(UserMfaMethod), ds.getRepository(User), config);
    twoFactor = new TwoFactorService(ds.getRepository(User), ds.getRepository(UserMfaMethod), config, otp, passkeys, mail as any);
    methods = new TwoFactorMethodsService(ds.getRepository(UserMfaMethod), twoFactor, passkeys, otp);
    auth = new AuthService(jwt, config, ds.getRepository(User), new PlatformAccessService(ds.getRepository(Tenant)), twoFactor);
  };

  beforeEach(async () => {
    await ds.query('TRUNCATE TABLE two_factor_codes, user_mfa_methods, user_tenants, users, tenants RESTART IDENTITY CASCADE');
    jwt = new JwtService({ secret: 'test-secret', signOptions: { expiresIn: '7d' } });
    env = { JWT_SECRET: 'test-secret', FRONTEND_URL: ORIGIN };
    mail = { sendTwoFactorNotice: jest.fn().mockResolvedValue(undefined), sendTwoFactorCode: jest.fn().mockResolvedValue(undefined) };
    sms = { sendSms: jest.fn().mockResolvedValue({ success: true, subId: 'sub-1' }) };
    build();
    tenantId = ((await ds.getRepository(Tenant).save(ds.getRepository(Tenant).create({ name: 'Go Solar', slug: 'go-solar' } as any))) as any).id;
  });

  const createUser = (email: string, extra: Partial<User> = {}) =>
    bcrypt.hash(PASSWORD, 4).then((password) => ds.getRepository(User).save(ds.getRepository(User).create({ name: email.split('@')[0], email, password, ...extra } as Partial<User>)));
  const owner = () => createUser('owner@metrichat.co', { isSuperAdmin: true, platformRole: 'platform_owner' });
  const codeFor = (secret: string, offsetSteps = 0) => hotp(base32Decode(secret), stepAt(Date.now()) + offsetSteps);
  const enrollTotp = async (userId: string) => {
    const setup = await twoFactor.startSetup(userId);
    const { recoveryCodes } = await twoFactor.confirmSetup(userId, codeFor(setup.secret, -1));
    return { secret: setup.secret, recoveryCodes: recoveryCodes! };
  };
  const enrollPasskey = async (userId: string, key = new TestAuthenticator('localhost', ORIGIN), label = 'YubiKey') => {
    const options = await methods.passkeyRegistrationOptions(userId);
    const out = await methods.registerPasskey(userId, key.register(options) as any, label);
    return { key, ...out };
  };
  const challengeFor = async (email: string) => (await auth.login(email, PASSWORD)) as any;
  const lastCode = () => mail.sendTwoFactorCode.mock.calls.at(-1)![0].code as string;
  /** Saca el código de un envío por WhatsApp simulado. */
  const whatsappCode = (fetchMock: jest.Mock) => JSON.parse(fetchMock.mock.calls.at(-1)[1].body).template.components[0].parameters[0].text as string;
  const allowResend = () => ds.query(`UPDATE two_factor_codes SET created_at = created_at - interval '2 minutes'`);

  // ── Política y sesiones ─────────────────────────────────

  // ── Plazo de gracia ─────────────────────────────────────

  it('plazo de 7 días: usa el panel con aviso, sin permisos críticos ni acceso a cuentas de clientes', async () => {
    const u = await owner();
    const before = Date.now();
    const session: any = await auth.login(u.email, PASSWORD);
    const until = new Date(session.user.twoFactor.graceUntil).getTime();
    expect(until - before).toBeGreaterThan(7 * 86_400_000 - 60_000);
    expect(until - before).toBeLessThan(7 * 86_400_000 + 60_000);
    expect(session.user).toMatchObject({ isSuperAdmin: false, platformRole: 'platform_owner', twoFactor: { required: true, enabled: false, verified: false, setupRequired: false } });
    expect(session.redirectTo).toBe('/admin');
    expect(session.user.platformPermissions).toEqual(expect.arrayContaining(['finance.read', 'finance.write', 'tenants.manage', 'settings.manage']));
    expect(session.user.platformPermissions).not.toEqual(expect.arrayContaining(['platform.roles.manage']));
    expect(session.user.platformPermissions).not.toContain('finance.close');

    const me: any = await auth.validateToken(jwt.verify(session.access_token));
    expect(me).toMatchObject({ isSuperAdmin: false, twoFactorGrace: true });
    expect(hasPlatformPermission(me, 'finance.write')).toBe(true);
    expect(hasPlatformPermission(me, 'platform.roles.manage')).toBe(false);
    expect(blockedByTwoFactorGrace(me, 'platform.roles.manage')).toBe(true);
    // El panel de owner sigue disponible; las cuentas de clientes no (sin `isSuperAdmin`).
    const ctx = { switchToHttp: () => ({ getRequest: () => ({ user: me }) }) } as any;
    expect(new SuperAdminGuard().canActivate(ctx)).toBe(true);

    // El plazo se fija una vez: volver a entrar no lo extiende.
    await new Promise((r) => setTimeout(r, 20));
    const again: any = await auth.login(u.email, PASSWORD);
    expect(again.user.twoFactor.graceUntil).toBe(session.user.twoFactor.graceUntil);

    // Dentro del plazo puede configurar la verificación; al hacerlo, el plazo deja de aplicar.
    await enrollTotp(u.id);
    expect(((await auth.login(u.email, PASSWORD)) as any).requires2fa).toBe(true);
  });

  it('al vencer el plazo pierde los permisos de plataforma hasta configurarla', async () => {
    const u = await owner();
    await auth.login(u.email, PASSWORD);
    await ds.query(`UPDATE users SET two_factor_grace_until = now() - interval '1 minute' WHERE id = $1`, [u.id]);
    const session: any = await auth.login(u.email, PASSWORD);
    expect(session.user).toMatchObject({ isSuperAdmin: false, platformRole: null, platformPermissions: [], twoFactor: { setupRequired: true, graceUntil: null } });
    expect(session.redirectTo).toBe('/seguridad/verificacion');
    const ctx = { switchToHttp: () => ({ getRequest: () => ({ user: session.user }) }) } as any;
    expect(() => new SuperAdminGuard().canActivate(ctx)).toThrow();
    // Igual puede configurarla.
    await expect(twoFactor.startSetup(u.id)).resolves.toBeDefined();
  });

  it('el soporte dentro del plazo no entra a las cuentas de clientes', async () => {
    const s = await createUser('soporte@metrichat.co', { platformRole: 'platform_support' });
    const session: any = await auth.login(s.email, PASSWORD);
    expect(session.user).toMatchObject({ platformRole: 'platform_support', tenantRoles: [] });
    expect(session.user.platformPermissions).toEqual(['tenants.read']);
  });

  it('recibir un rol de plataforma empieza un plazo nuevo', async () => {
    const u = await createUser('nuevo@metrichat.co', { twoFactorGraceUntil: new Date(Date.now() - 86_400_000) } as Partial<User>);
    const users = new UsersService(ds.getRepository(User), ds.getRepository(UserTenant), ds);
    await owner(); // para no dejar la plataforma sin owner
    await users.setPlatformRole(u.id, 'platform_finance');
    const session: any = await auth.login(u.email, PASSWORD);
    expect(session.user.twoFactor.graceUntil).not.toBeNull();
    expect(session.user.platformRole).toBe('platform_finance');
  });

  it('sin plazo (TWO_FACTOR_GRACE_DAYS=0): sesión sin permisos de plataforma y obligación de configurar', async () => {
    env = { ...env, TWO_FACTOR_GRACE_DAYS: '0' };
    build();
    const u = await owner();
    const session: any = await auth.login(u.email, PASSWORD);
    expect(session.user).toMatchObject({ isSuperAdmin: false, platformPermissions: [], twoFactor: { required: true, enabled: false, setupRequired: true } });
    expect(session.redirectTo).toBe('/seguridad/verificacion');
    const legacy = jwt.sign({ sub: u.id, email: u.email, isSuperAdmin: true });
    expect(await auth.validateToken(jwt.verify(legacy))).toMatchObject({ isSuperAdmin: false });
  });

  it('correo y WhatsApp no pueden ser el único método', async () => {
    const u = await owner();
    await expect(methods.startBackup(u.id, 'email')).rejects.toThrow(/solo de respaldo/);
  });

  // ── App autenticadora ───────────────────────────────────

  it('app autenticadora: activa, pide el código al entrar y no deja reusarlo', async () => {
    const u = await owner();
    const setup = await twoFactor.startSetup(u.id);
    expect(setup.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    await expect(twoFactor.confirmSetup(u.id, '000000')).rejects.toThrow(/no es válido/);
    const { recoveryCodes } = await twoFactor.confirmSetup(u.id, codeFor(setup.secret));
    expect(recoveryCodes).toHaveLength(10);
    expect(mail.sendTwoFactorNotice).toHaveBeenCalledWith(expect.objectContaining({ event: 'enabled' }));

    const first = await challengeFor(u.email);
    expect(first).toMatchObject({ requires2fa: true, methods: ['totp', 'recovery'], preferred: 'totp' });
    expect(await auth.authenticateToken(first.challengeToken)).toBeNull();
    const session = await auth.completeTwoFactor(first.challengeToken, codeFor(setup.secret, 1), 'totp');
    expect(session.user).toMatchObject({ isSuperAdmin: true, twoFactor: { verified: true } });
    const again = await challengeFor(u.email);
    await expect(auth.completeTwoFactor(again.challengeToken, codeFor(setup.secret, 1))).rejects.toThrow(/no es válido/);
  });

  it('códigos de recuperación: un solo uso; regenerarlos pide la app y anula los anteriores', async () => {
    const u = await owner();
    const { secret, recoveryCodes } = await enrollTotp(u.id);
    const c = await challengeFor(u.email);
    await auth.completeTwoFactor(c.challengeToken, recoveryCodes[0].toLowerCase());
    expect(mail.sendTwoFactorNotice).toHaveBeenCalledWith(expect.objectContaining({ event: 'recovery_used' }));
    const reuse = await challengeFor(u.email);
    await expect(auth.completeTwoFactor(reuse.challengeToken, recoveryCodes[0])).rejects.toThrow(/no es válido/);
    await expect(twoFactor.regenerateRecoveryCodes(u.id, { code: recoveryCodes[1] })).rejects.toThrow(/Confirma/);
    const fresh = await twoFactor.regenerateRecoveryCodes(u.id, { code: codeFor(secret, 1) });
    expect(fresh.recoveryCodes).toHaveLength(10);
    const old = await challengeFor(u.email);
    await expect(auth.completeTwoFactor(old.challengeToken, recoveryCodes[2])).rejects.toThrow(/no es válido/);
  });

  it('bloquea 15 minutos tras 5 intentos errados', async () => {
    const u = await owner();
    const { secret } = await enrollTotp(u.id);
    const c = await challengeFor(u.email);
    for (let i = 0; i < 5; i++) await expect(auth.completeTwoFactor(c.challengeToken, '000000')).rejects.toThrow();
    await expect(auth.completeTwoFactor(c.challengeToken, codeFor(secret, 1))).rejects.toThrow(/Demasiados intentos/);
  });

  // ── Llaves de acceso ────────────────────────────────────

  it('llave de acceso como primer método: activa la verificación y entra con la llave', async () => {
    const u = await owner();
    const { key, recoveryCodes, passkey } = await enrollPasskey(u.id);
    expect(recoveryCodes).toHaveLength(10);
    expect(passkey.label).toBe('YubiKey');
    const [row] = await ds.query('SELECT credential_id, public_key, counter FROM user_mfa_methods WHERE user_id = $1', [u.id]);
    expect(row).toMatchObject({ credential_id: key.id, counter: '0' });

    const c = await challengeFor(u.email);
    expect(c).toMatchObject({ methods: ['passkey', 'recovery'], preferred: 'passkey' });
    const options = await auth.passkeyChallengeOptions(c.challengeToken);
    expect(options.allowCredentials).toEqual([expect.objectContaining({ id: key.id })]);
    expect(options.rpId).toBe('localhost');
    const session = await auth.completeWithPasskey(c.challengeToken, key.authenticate(options) as any);
    expect(session.user).toMatchObject({ isSuperAdmin: true, twoFactor: { verified: true } });
    expect((await ds.query('SELECT counter FROM user_mfa_methods WHERE user_id = $1', [u.id]))[0].counter).toBe('1');
  });

  it('rechaza una llave de otro sitio (phishing), un desafío reusado y un contador que retrocede', async () => {
    const u = await owner();
    const { key } = await enrollPasskey(u.id);
    const c = await challengeFor(u.email);

    let options = await auth.passkeyChallengeOptions(c.challengeToken);
    await expect(auth.completeWithPasskey(c.challengeToken, key.authenticate(options, { origin: 'https://metrichat-falso.co' }) as any)).rejects.toThrow(/no fue aceptada/);

    options = await auth.passkeyChallengeOptions(c.challengeToken);
    const good = key.authenticate(options);
    await auth.completeWithPasskey(c.challengeToken, good as any);
    await expect(auth.completeWithPasskey(c.challengeToken, good as any)).rejects.toThrow(/expiró/); // el desafío ya se usó

    options = await auth.passkeyChallengeOptions(c.challengeToken);
    await expect(auth.completeWithPasskey(c.challengeToken, key.authenticate(options, { reuseCounter: true }) as any)).rejects.toThrow(/no fue aceptada/);

    // Otra llave no registrada tampoco sirve.
    options = await auth.passkeyChallengeOptions(c.challengeToken);
    const stranger = new TestAuthenticator('localhost', ORIGIN);
    await expect(auth.completeWithPasskey(c.challengeToken, stranger.authenticate(options) as any)).rejects.toThrow(/no fue aceptada/);
  });

  it('no deja quitar el único método fuerte; con dos, sí', async () => {
    const u = await owner();
    const { passkey } = await enrollPasskey(u.id);
    await expect(methods.removePasskey(u.id, passkey.id)).rejects.toThrow(/único método fuerte/);
    const { recoveryCodes } = await enrollTotp(u.id);
    expect(recoveryCodes).toBeNull(); // ya estaba activa: no se regeneran
    await methods.removePasskey(u.id, passkey.id);
    await expect(twoFactor.removeTotp(u.id)).rejects.toThrow(/al menos un método fuerte/);
  });

  // ── Correo ──────────────────────────────────────────────

  it('respaldo por correo: se confirma con un código y sirve para entrar', async () => {
    const u = await owner();
    await enrollTotp(u.id);
    const sent = await methods.startBackup(u.id, 'email');
    expect(sent).toMatchObject({ sentTo: 'ow•••@metrichat.co', expiresInMinutes: 10 });
    expect(mail.sendTwoFactorCode).toHaveBeenCalledWith(expect.objectContaining({ to: u.email, purpose: 'enroll' }));
    await expect(methods.confirmBackup(u.id, 'email', '000000')).rejects.toThrow(/no es válido/);
    await methods.confirmBackup(u.id, 'email', lastCode());
    expect((await twoFactor.status(u.id)).email).toMatchObject({ enabled: true });

    const c = await challengeFor(u.email);
    expect(c.methods).toEqual(['totp', 'email', 'recovery']);
    await auth.sendChallengeCode(c.challengeToken, 'email');
    await expect(auth.sendChallengeCode(c.challengeToken, 'email')).rejects.toThrow(/Espera \d+ segundos/);
    const code = lastCode();
    const session = await auth.completeTwoFactor(c.challengeToken, code, 'email');
    expect(session.user.twoFactor.verified).toBe(true);
    // El código ya se usó.
    await expect(auth.completeTwoFactor(c.challengeToken, code, 'email')).rejects.toThrow(/no es válido/);
  });

  it('un código de correo deja de servir tras 5 intentos o si se pide uno nuevo', async () => {
    const u = await owner();
    await enrollTotp(u.id);
    await methods.startBackup(u.id, 'email');
    await methods.confirmBackup(u.id, 'email', lastCode());
    const c = await challengeFor(u.email);
    await auth.sendChallengeCode(c.challengeToken, 'email');
    const first = lastCode();
    await allowResend();
    await auth.sendChallengeCode(c.challengeToken, 'email');
    await expect(auth.completeTwoFactor(c.challengeToken, first, 'email')).rejects.toThrow(/no es válido/);

    // Cinco intentos errados sobre el código vigente lo anulan, aunque después llegue el correcto.
    const current = lastCode();
    await ds.query('UPDATE users SET two_factor_failed_attempts = -100 WHERE id = $1', [u.id]); // aísla el contador del código del bloqueo general
    for (let i = 0; i < 5; i++) await expect(auth.completeTwoFactor(c.challengeToken, '000000', 'email')).rejects.toThrow(/no es válido/);
    await expect(auth.completeTwoFactor(c.challengeToken, current, 'email')).rejects.toThrow(/no es válido/);
  });

  // ── WhatsApp ────────────────────────────────────────────

  it('WhatsApp: no disponible sin configurar; configurado, envía la plantilla de autenticación', async () => {
    const u = await owner();
    await enrollTotp(u.id);
    expect((await twoFactor.status(u.id)).whatsapp.available).toBe(false);
    await expect(methods.startBackup(u.id, 'whatsapp', '+573001234567')).rejects.toThrow(/no está disponible/);

    env = { ...env, WHATSAPP_2FA_PHONE_NUMBER_ID: '123', WHATSAPP_2FA_ACCESS_TOKEN: 'tok', WHATSAPP_2FA_TEMPLATE: 'codigo_acceso' };
    build();
    const fetchMock = jest.fn(async () => ({ ok: true, text: async () => '{}' }));
    global.fetch = fetchMock as any;
    await expect(methods.startBackup(u.id, 'whatsapp', '300 123')).rejects.toThrow(/indicativo/);
    const sent = await methods.startBackup(u.id, 'whatsapp', '+57 300 123 4567');
    expect(sent.sentTo).toBe('+57 ••• ••• 4567');
    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url).toBe('https://graph.facebook.com/v21.0/123/messages');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ to: '573001234567', type: 'template', template: { name: 'codigo_acceso', language: { code: 'es' } } });
    expect(body.template.components[1]).toMatchObject({ type: 'button', sub_type: 'url' });
    await methods.confirmBackup(u.id, 'whatsapp', whatsappCode(fetchMock));

    const c = await challengeFor(u.email);
    expect(c.methods).toContain('whatsapp');
    await auth.sendChallengeCode(c.challengeToken, 'whatsapp');
    const session = await auth.completeTwoFactor(c.challengeToken, whatsappCode(fetchMock), 'whatsapp');
    expect(session.user.twoFactor.verified).toBe(true);

    // Si Meta rechaza el envío, el código no queda vigente ni cuenta para el límite.
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, text: async () => 'error' } as never);
    await allowResend();
    const c2 = await challengeFor(u.email);
    await expect(auth.sendChallengeCode(c2.challengeToken, 'whatsapp')).rejects.toThrow(/No pudimos enviar/);
    global.fetch = realFetch;
  });

  // ── SMS (Labsmobile de la plataforma) ───────────────────

  it('SMS: no disponible sin credenciales de Labsmobile; con ellas, respaldo y código para entrar', async () => {
    const u = await owner();
    await enrollTotp(u.id);
    expect((await twoFactor.status(u.id)).sms.available).toBe(false);
    await expect(methods.startBackup(u.id, 'sms', '+573001234567')).rejects.toThrow(/SMS aún no está disponible/);

    env = { ...env, LABSMOBILE_USERNAME: 'metrichat', LABSMOBILE_TOKEN: 'tok', SMS_2FA_SENDER: 'METRICHAT' };
    build();
    await expect(methods.startBackup(u.id, 'sms', '3001234567')).rejects.toThrow(/indicativo/);
    const sent = await methods.startBackup(u.id, 'sms', '+57 300 123 4567');
    expect(sent.sentTo).toBe('+57 ••• ••• 4567');
    const [to, message, sender] = sms.sendSms.mock.calls[0];
    expect(to).toBe('+573001234567');
    expect(sender).toBe('METRICHAT');
    const smsCode = () => /(\d{6})/.exec(sms.sendSms.mock.calls.at(-1)![1])![1];
    expect(message).toContain(smsCode());
    await methods.confirmBackup(u.id, 'sms', smsCode());
    expect((await twoFactor.status(u.id)).sms).toMatchObject({ enabled: true, phone: '+57 ••• ••• 4567' });

    const c = await challengeFor(u.email);
    expect(c.methods).toEqual(['totp', 'sms', 'recovery']);
    await auth.sendChallengeCode(c.challengeToken, 'sms');
    const session = await auth.completeTwoFactor(c.challengeToken, smsCode(), 'sms');
    expect(session.user.twoFactor.verified).toBe(true);
    // El código de SMS no sirve por otro canal.
    await allowResend();
    await auth.sendChallengeCode(c.challengeToken, 'sms');
    await expect(auth.completeTwoFactor(c.challengeToken, smsCode(), 'email')).rejects.toThrow(/no es válido/);
  });

  it('cambiar el número: el anterior sigue activo hasta confirmar el nuevo', async () => {
    const u = await owner();
    await enrollTotp(u.id);
    env = { ...env, LABSMOBILE_USERNAME: 'metrichat', LABSMOBILE_TOKEN: 'tok' };
    build();
    const lastSms = () => sms.sendSms.mock.calls.at(-1)!;
    const codeOf = () => /(\d{6})/.exec(lastSms()[1])![1];
    await methods.startBackup(u.id, 'sms', '+573001111111');
    expect(await methods.confirmBackup(u.id, 'sms', codeOf())).toMatchObject({ changed: false, destination: '+57 ••• ••• 1111' });

    // Pide el cambio a otro número, pero no lo confirma.
    await allowResend();
    await methods.startBackup(u.id, 'sms', '+573002222222');
    expect(lastSms()[0]).toBe('+573002222222');
    expect((await twoFactor.status(u.id)).sms).toMatchObject({ enabled: true, phone: '+57 ••• ••• 1111', pendingPhone: '+57 ••• ••• 2222' });
    // El número actual sigue sirviendo para entrar.
    const c = await challengeFor(u.email);
    expect(c.methods).toContain('sms');
    await auth.sendChallengeCode(c.challengeToken, 'sms');
    expect(lastSms()[0]).toBe('+573001111111');
    await auth.completeTwoFactor(c.challengeToken, codeOf(), 'sms');

    // Confirma el cambio: desde ahí los códigos van al número nuevo.
    await allowResend();
    await methods.startBackup(u.id, 'sms', '+573002222222');
    expect(await methods.confirmBackup(u.id, 'sms', codeOf())).toMatchObject({ changed: true, destination: '+57 ••• ••• 2222' });
    expect((await twoFactor.status(u.id)).sms).toMatchObject({ phone: '+57 ••• ••• 2222', pendingPhone: null });
    const c2 = await challengeFor(u.email);
    await allowResend();
    await auth.sendChallengeCode(c2.challengeToken, 'sms');
    expect(lastSms()[0]).toBe('+573002222222');

    // Un cambio abandonado se puede cancelar sin tocar el número activo. (Van 5 SMS: se simula que pasó la hora del límite.)
    await ds.query(`UPDATE two_factor_codes SET created_at = created_at - interval '61 minutes'`);
    await methods.startBackup(u.id, 'sms', '+573003333333');
    await methods.cancelPhoneChange(u.id, 'sms');
    expect((await twoFactor.status(u.id)).sms).toMatchObject({ phone: '+57 ••• ••• 2222', pendingPhone: null });
    await expect(methods.startBackup(u.id, 'sms', '+573002222222')).rejects.toThrow(/ya está activo/);
  });

  it('avisa por correo cada cambio de métodos (sin duplicar el de la primera activación)', async () => {
    const u = await owner();
    await enrollPasskey(u.id);
    await twoFactor.notifyMethodChange(u.id, 'method_added', 'la app autenticadora');
    expect(mail.sendTwoFactorNotice.mock.calls.map((c) => c[0].event)).toEqual(['enabled', 'method_added']);
    expect(mail.sendTwoFactorNotice).toHaveBeenLastCalledWith(expect.objectContaining({ to: u.email, method: 'la app autenticadora' }));
    await expect(methods.removeBackup(u.id, 'email')).rejects.toThrow(/no está activo/);
  });

  it('SMS: si Labsmobile rechaza el envío, el código no queda vigente; sin credenciales deja de ofrecerse', async () => {
    const u = await owner();
    await enrollTotp(u.id);
    env = { ...env, LABSMOBILE_USERNAME: 'metrichat', LABSMOBILE_TOKEN: 'tok' };
    build();
    await methods.startBackup(u.id, 'sms', '+573001234567');
    await methods.confirmBackup(u.id, 'sms', /(\d{6})/.exec(sms.sendSms.mock.calls.at(-1)![1])![1]);

    sms.sendSms.mockResolvedValueOnce({ success: false, error: 'code_23' });
    const c = await challengeFor(u.email);
    await expect(auth.sendChallengeCode(c.challengeToken, 'sms')).rejects.toThrow(/No pudimos enviar el código por SMS/);
    expect(await ds.getRepository(TwoFactorCode).count({ where: { userId: u.id, purpose: 'login' } })).toBe(0);

    // Si se quitan las credenciales, el SMS ya no aparece como opción para entrar.
    env = { JWT_SECRET: 'test-secret', FRONTEND_URL: ORIGIN };
    build();
    expect((await challengeFor(u.email)).methods).toEqual(['totp', 'recovery']);
    await expect(auth.sendChallengeCode(c.challengeToken, 'sms')).rejects.toThrow(/no está disponible/);
  });

  // ── Preferencia, soporte, personas sin rol y reinicio ───

  it('método preferido: solo uno disponible', async () => {
    const u = await owner();
    await enrollPasskey(u.id);
    await enrollTotp(u.id);
    await expect(twoFactor.setPreferred(u.id, 'whatsapp')).rejects.toThrow(/no disponible/);
    await twoFactor.setPreferred(u.id, 'totp');
    expect((await challengeFor(u.email)).preferred).toBe('totp');
  });

  it('el soporte de plataforma solo ve todas las cuentas con sesión verificada', async () => {
    const s = await createUser('soporte@metrichat.co', { platformRole: 'platform_support' });
    expect(((await auth.login(s.email, PASSWORD)) as any).user.tenantRoles).toEqual([]);
    const { secret } = await enrollTotp(s.id);
    const c = await challengeFor(s.email);
    const session = await auth.completeTwoFactor(c.challengeToken, codeFor(secret, 1));
    expect(session.user.tenantRoles).toEqual([expect.objectContaining({ tenantId, role: 'support', virtual: true })]);
  });

  it('las personas sin rol de plataforma no tienen segundo paso', async () => {
    const agent = await createUser('agente@gosolar.co');
    await ds.getRepository(UserTenant).save(ds.getRepository(UserTenant).create({ userId: agent.id, tenantId, role: 'agent', status: 'active' } as any));
    const session: any = await auth.login(agent.email, PASSWORD);
    expect(session.user.twoFactor).toMatchObject({ required: false, setupRequired: false });
    await expect(twoFactor.startSetup(agent.id)).rejects.toThrow(/usuarios de plataforma/);
    await expect(methods.passkeyRegistrationOptions(agent.id)).rejects.toThrow(/usuarios de plataforma/);
  });

  it('otro owner la reinicia (no la propia) y se borran todos los métodos', async () => {
    const u = await owner();
    const other = await createUser('fin@metrichat.co', { platformRole: 'platform_finance' });
    await enrollPasskey(other.id);
    await methods.startBackup(other.id, 'email');
    await expect(twoFactor.reset(u.id, u)).rejects.toThrow(/propia/);
    await twoFactor.reset(other.id, u);
    expect(await ds.getRepository(UserMfaMethod).count({ where: { userId: other.id } })).toBe(0);
    expect(await ds.getRepository(TwoFactorCode).count({ where: { userId: other.id } })).toBe(0);
    expect(((await auth.login(other.email, PASSWORD)) as any).user.twoFactor).toMatchObject({ setupRequired: true });
  });
});
