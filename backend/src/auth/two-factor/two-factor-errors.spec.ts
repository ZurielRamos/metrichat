import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { TenantAccessGuard } from '../tenant-access.guard';
import { noTenantAccess } from './two-factor-errors';

describe('acceso a cuentas durante el plazo de la verificación en dos pasos', () => {
  const T1 = '11111111-1111-4111-8111-111111111111';
  const ctx = (user: unknown) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ method: 'GET', path: '/api/x', params: { tenantId: T1 }, query: {}, body: {}, user }) }) }) as unknown as ExecutionContext;

  it('el owner dentro del plazo no entra a cuentas ajenas y se le dice qué falta', () => {
    const owner = { isSuperAdmin: false, platformRole: 'platform_owner', twoFactorGrace: true, tenantRoles: [] };
    try {
      new TenantAccessGuard().canActivate(ctx(owner));
      throw new Error('debió rechazar');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect((err as ForbiddenException).getResponse()).toMatchObject({ code: 'TWO_FACTOR_REQUIRED' });
    }
  });

  it('con la verificación hecha (isSuperAdmin) entra; sin plazo el mensaje es el normal', () => {
    expect(new TenantAccessGuard().canActivate(ctx({ isSuperAdmin: true, tenantRoles: [] }))).toBe(true);
    expect(noTenantAccess({}).getResponse()).toMatchObject({ message: 'No tienes acceso a esta cuenta' });
  });
});
