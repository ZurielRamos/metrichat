import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PlatformPermissionGuard, RequirePlatformPermission } from './platform-permission.guard';
import { PlatformRole, hasPlatformPermission, platformClaims, resolvePlatformRole } from './platform-permissions';

describe('platform-permissions', () => {
  it('isSuperAdmin equivale a platform_owner', () => {
    expect(resolvePlatformRole({ isSuperAdmin: true })).toBe(PlatformRole.OWNER);
  });

  it('ignora roles desconocidos y usuarios sin rol', () => {
    expect(resolvePlatformRole({ platformRole: 'root' })).toBeNull();
    expect(resolvePlatformRole({})).toBeNull();
    expect(resolvePlatformRole(null)).toBeNull();
    expect(platformClaims({})).toEqual({ platformRole: null, platformPermissions: [] });
  });

  it('aplica la matriz de permisos', () => {
    const finance = { platformRole: PlatformRole.FINANCE };
    expect(hasPlatformPermission(finance, 'finance.write')).toBe(true);
    expect(hasPlatformPermission(finance, 'finance.close')).toBe(false);
    expect(hasPlatformPermission({ platformRole: PlatformRole.SUPPORT }, 'finance.read')).toBe(false);
    expect(hasPlatformPermission({ platformRole: PlatformRole.SUPPORT }, 'tenants.support')).toBe(true);
    expect(hasPlatformPermission({ platformRole: PlatformRole.VIEWER }, 'finance.write')).toBe(false);
    expect(hasPlatformPermission({ isSuperAdmin: true }, 'finance.close')).toBe(true);
  });
});

describe('PlatformPermissionGuard', () => {
  class Dummy {
    @RequirePlatformPermission('finance.read')
    read() {}
    open() {}
  }
  const ctx = (handler: any, user: any) =>
    ({
      getHandler: () => handler,
      getClass: () => Dummy,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;
  const guard = new PlatformPermissionGuard(new Reflector());

  it('permite con el permiso requerido', () => {
    expect(guard.canActivate(ctx(Dummy.prototype.read, { platformRole: PlatformRole.VIEWER }))).toBe(true);
  });

  it('niega sin el permiso', () => {
    expect(() => guard.canActivate(ctx(Dummy.prototype.read, { platformRole: PlatformRole.SUPPORT }))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx(Dummy.prototype.read, {}))).toThrow(ForbiddenException);
  });

  it('niega por defecto una ruta sin permisos declarados', () => {
    expect(() => guard.canActivate(ctx(Dummy.prototype.open, { isSuperAdmin: true }))).toThrow(ForbiddenException);
  });
});
