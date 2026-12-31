import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of, throwError, lastValueFrom } from 'rxjs';
import { PlatformActivityInterceptor } from './platform-activity.interceptor';
import { effectiveSenderId } from '../auth/platform-permissions';

const T1 = '11111111-1111-4111-8111-111111111111';
const CONV = '22222222-2222-4222-8222-222222222222';

function setup(opts: { user: any; method?: string; params?: any; body?: any; path?: string; auditRead?: boolean; auditTenantId?: string }) {
  const tenantAudit = { log: jest.fn().mockResolvedValue(undefined) };
  const platformAudit = { log: jest.fn().mockResolvedValue(undefined) };
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(!!opts.auditRead) } as unknown as Reflector;
  const interceptor = new PlatformActivityInterceptor(reflector, tenantAudit as any, platformAudit as any);
  const req = {
    method: opts.method ?? 'POST',
    path: opts.path ?? '/api/chats/conversations/x/send',
    route: { path: '/api/chats/conversations/:id/send' },
    ip: '1.2.3.4',
    headers: { 'user-agent': 'jest' },
    params: opts.params ?? { id: CONV },
    query: {},
    body: opts.body ?? { content: 'secreto', tenantId: T1 },
    user: opts.user,
    auditTenantId: opts.auditTenantId,
  };
  const ctx = {
    getType: () => 'http',
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ statusCode: 201 }) }),
  } as unknown as ExecutionContext;
  return { interceptor, ctx, tenantAudit, platformAudit };
}

const support = {
  id: 'u1',
  name: 'Sofía Soporte',
  email: 'sofia@metrichat.co',
  platformRole: 'platform_support',
  tenantRoles: [{ tenantId: T1, role: 'support', virtual: true, tenant: { slug: 'acme' } }],
};
const flush = () => new Promise((r) => setImmediate(r));

describe('PlatformActivityInterceptor', () => {
  it('registra la escritura del soporte con nombre, rol, IP y solo los nombres de los campos', async () => {
    const { interceptor, ctx, tenantAudit } = setup({ user: support });
    await lastValueFrom(interceptor.intercept(ctx, { handle: () => of('ok') }));
    await flush();
    expect(tenantAudit.log).toHaveBeenCalledTimes(1);
    const entry = tenantAudit.log.mock.calls[0][0];
    expect(entry).toMatchObject({
      tenantId: T1,
      actorId: 'u1',
      actorLabel: 'Sofía Soporte (sofia@metrichat.co)',
      actorRole: 'support',
      viaPlatform: true,
      ip: '1.2.3.4',
      action: 'platform.write',
      targetType: 'chats',
      targetId: CONV,
    });
    expect(entry.metadata).toMatchObject({ method: 'POST', outcome: 'ok', statusCode: 201, fields: ['content', 'tenantId'] });
    expect(JSON.stringify(entry)).not.toContain('secreto');
  });

  it('registra también la petición que falla', async () => {
    const { interceptor, ctx, tenantAudit } = setup({ user: support });
    await expect(
      lastValueFrom(interceptor.intercept(ctx, { handle: () => throwError(() => Object.assign(new Error('x'), { getStatus: () => 403 })) })),
    ).rejects.toThrow();
    await flush();
    expect(tenantAudit.log.mock.calls[0][0].metadata).toMatchObject({ outcome: 'error', statusCode: 403 });
  });

  it('ignora lecturas normales y registra las marcadas con @AuditRead', async () => {
    const plain = setup({ user: support, method: 'GET' });
    await lastValueFrom(plain.interceptor.intercept(plain.ctx, { handle: () => of(1) }));
    await flush();
    expect(plain.tenantAudit.log).not.toHaveBeenCalled();

    const audited = setup({ user: support, method: 'GET', auditRead: true });
    await lastValueFrom(audited.interceptor.intercept(audited.ctx, { handle: () => of(1) }));
    await flush();
    expect(audited.tenantAudit.log.mock.calls[0][0].action).toBe('platform.read');
  });

  it('no registra a personas de la cuenta ni a un miembro real aunque sea de plataforma', async () => {
    const regular = setup({ user: { id: 'u2', name: 'A', email: 'a@x.co', tenantRoles: [{ tenantId: T1, role: 'admin' }] } });
    await lastValueFrom(regular.interceptor.intercept(regular.ctx, { handle: () => of(1) }));
    const member = setup({ user: { ...support, tenantRoles: [{ tenantId: T1, role: 'admin', tenant: {} }] } });
    await lastValueFrom(member.interceptor.intercept(member.ctx, { handle: () => of(1) }));
    await flush();
    expect(regular.tenantAudit.log).not.toHaveBeenCalled();
    expect(member.tenantAudit.log).not.toHaveBeenCalled();
  });

  it('toma la cuenta que resolvió el guard, y si no hay cuenta lo manda a la auditoría de plataforma', async () => {
    const viaGuard = setup({ user: support, body: {}, auditTenantId: T1 });
    await lastValueFrom(viaGuard.interceptor.intercept(viaGuard.ctx, { handle: () => of(1) }));
    await flush();
    expect(viaGuard.tenantAudit.log.mock.calls[0][0].tenantId).toBe(T1);

    const none = setup({ user: support, body: {}, path: '/api/users' });
    await lastValueFrom(none.interceptor.intercept(none.ctx, { handle: () => of(1) }));
    await flush();
    expect(none.tenantAudit.log).not.toHaveBeenCalled();
    expect(none.platformAudit.log.mock.calls[0][0].action).toBe('platform.write.untenanted');
  });

  it('un error al auditar no rompe la petición', async () => {
    const { interceptor, ctx, tenantAudit } = setup({ user: support });
    tenantAudit.log.mockRejectedValue(new Error('db caída'));
    await expect(lastValueFrom(interceptor.intercept(ctx, { handle: () => of('ok') }))).resolves.toBe('ok');
  });
});

describe('effectiveSenderId', () => {
  it('el personal de plataforma siempre firma con su propio id', () => {
    expect(effectiveSenderId({ id: 'staff', platformRole: 'platform_support' }, 'otra-persona')).toBe('staff');
    expect(effectiveSenderId({ id: 'owner', isSuperAdmin: true }, undefined)).toBe('owner');
  });
  it('los demás conservan lo solicitado', () => {
    expect(effectiveSenderId({ id: 'u' }, 'x')).toBe('x');
  });
});
