import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { isTrialLocked, TenantAccessGuard } from './tenant-access.guard';

const T1 = '11111111-1111-4111-8111-111111111111';
const past = () => new Date(Date.now() - 60_000);
const future = () => new Date(Date.now() + 86_400_000);

function run(method: string, tenant: Record<string, unknown> | null, opts: { superAdmin?: boolean; tenantId?: string | null } = {}) {
  const user = {
    id: 'u1',
    isSuperAdmin: !!opts.superAdmin,
    tenantRoles: tenant ? [{ tenantId: T1, role: 'owner', tenant: { id: T1, ...tenant } }] : [],
  };
  const request = {
    method,
    user,
    params: opts.tenantId === null ? {} : { tenantId: opts.tenantId ?? T1 },
    query: {},
    body: {},
  };
  const context: any = { switchToHttp: () => ({ getRequest: () => request }) };
  return new TenantAccessGuard().canActivate(context);
}

describe('isTrialLocked', () => {
  it('una cuenta normal nunca está bloqueada', () => {
    expect(isTrialLocked({ planStatus: 'active', trialEndsAt: null })).toBe(false);
    expect(isTrialLocked({ planStatus: 'active', trialEndsAt: past() })).toBe(false);
    expect(isTrialLocked({})).toBe(false);
    expect(isTrialLocked(null)).toBe(false);
    expect(isTrialLocked(undefined)).toBe(false);
  });
  it('una prueba en curso no está bloqueada', () => {
    expect(isTrialLocked({ planStatus: 'trial', trialEndsAt: future() })).toBe(false);
  });
  it('una prueba vencida está bloqueada, aunque el cron aún no la haya marcado', () => {
    expect(isTrialLocked({ planStatus: 'expired', trialEndsAt: past() })).toBe(true);
    expect(isTrialLocked({ planStatus: 'expired', trialEndsAt: null })).toBe(true);
    expect(isTrialLocked({ planStatus: 'trial', trialEndsAt: past() })).toBe(true);
  });
  it('acepta la fecha como texto (así llega tras serializar)', () => {
    expect(isTrialLocked({ planStatus: 'trial', trialEndsAt: past().toISOString() })).toBe(true);
    expect(isTrialLocked({ planStatus: 'trial', trialEndsAt: future().toISOString() })).toBe(false);
  });
});

describe('TenantAccessGuard con prueba vencida', () => {
  const expired = { planStatus: 'expired', trialEndsAt: past() };

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('rechaza %s con un código que la app puede reconocer', (method) => {
    try {
      run(method, expired);
      throw new Error('debía rechazar');
    } catch (e: any) {
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(e.getResponse()).toMatchObject({ code: 'TRIAL_EXPIRED', statusCode: 403 });
    }
  });

  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('permite %s: sigue pudiendo ver sus datos', (method) => {
    expect(run(method, expired)).toBe(true);
  });

  it('también bloquea una prueba que sigue "trial" pero cuya fecha ya pasó', () => {
    expect(() => run('POST', { planStatus: 'trial', trialEndsAt: past() })).toThrow(ForbiddenException);
  });

  it('una prueba en curso escribe con normalidad', () => {
    expect(run('POST', { planStatus: 'trial', trialEndsAt: future() })).toBe(true);
  });

  it('una cuenta normal, o una sin los campos nuevos (sesión vieja), escribe con normalidad', () => {
    expect(run('POST', { planStatus: 'active' })).toBe(true);
    expect(run('DELETE', {})).toBe(true);
  });

  it('el superadmin no queda bloqueado', () => {
    expect(run('POST', expired, { superAdmin: true })).toBe(true);
  });

  it('una petición sin cuenta (endpoints globales) no se ve afectada', () => {
    expect(run('POST', expired, { tenantId: null })).toBe(true);
  });

  it('sigue negando el acceso a quien no pertenece a la cuenta', () => {
    expect(() => run('GET', null)).toThrow('No tienes acceso a esta cuenta');
  });
});
