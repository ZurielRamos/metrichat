import { ForbiddenException } from '@nestjs/common';
import { of } from 'rxjs';
import { TrialLockInterceptor, allMembershipsLocked } from './trial-lock.interceptor';

const past = new Date(Date.now() - 60_000);
const future = new Date(Date.now() + 86_400_000);
const expired = { tenant: { planStatus: 'expired' } };
const trialDue = { tenant: { planStatus: 'trial', trialEndsAt: past } };
const trialOk = { tenant: { planStatus: 'trial', trialEndsAt: future } };
const active = { tenant: { planStatus: 'active' } };

function ctx(method: string, path: string, user: unknown) {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ method, path, user }) }),
  } as any;
}
const run = (method: string, path: string, user: unknown) =>
  new TrialLockInterceptor().intercept(ctx(method, path, user), { handle: () => of('ok') });

describe('allMembershipsLocked', () => {
  it('bloquea solo si todas las cuentas de la persona están vencidas', () => {
    expect(allMembershipsLocked({ tenantRoles: [expired] })).toBe(true);
    expect(allMembershipsLocked({ tenantRoles: [trialDue] })).toBe(true);
    expect(allMembershipsLocked({ tenantRoles: [expired, active] })).toBe(false);
    expect(allMembershipsLocked({ tenantRoles: [trialOk] })).toBe(false);
    expect(allMembershipsLocked({ tenantRoles: [] })).toBe(false);
    expect(allMembershipsLocked({ isSuperAdmin: true, tenantRoles: [expired] })).toBe(false);
    expect(allMembershipsLocked(undefined)).toBe(false);
  });
});

describe('TrialLockInterceptor', () => {
  const user = { tenantRoles: [expired] };
  it('rechaza escrituras con la prueba vencida, aunque la ruta no traiga tenantId', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(() => run(method, '/api/chats/conversations/abc/send-template', user)).toThrow(ForbiddenException);
    }
    try {
      run('POST', '/api/chats/conversations/abc/messages', user);
    } catch (e) {
      expect((e as ForbiddenException).getResponse()).toMatchObject({ code: 'TRIAL_EXPIRED' });
    }
  });
  it('deja leer, y deja sesión, perfil, notificaciones y registro', () => {
    expect(() => run('GET', '/api/chats/conversations', user)).not.toThrow();
    for (const path of ['/api/auth/profile', '/api/auth/accept-invite', '/api/notifications/read-all', '/api/devices', '/api/signup/start']) {
      expect(() => run('POST', path, user)).not.toThrow();
    }
  });
  it('no afecta cuentas activas, pruebas en curso ni peticiones sin sesión', () => {
    expect(() => run('POST', '/api/chats/conversations/abc/messages', { tenantRoles: [trialOk] })).not.toThrow();
    expect(() => run('POST', '/api/chats/conversations/abc/messages', { tenantRoles: [active] })).not.toThrow();
    expect(() => run('POST', '/api/webhooks/whatsapp', undefined)).not.toThrow();
  });
});
