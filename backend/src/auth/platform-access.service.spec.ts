import { PlatformAccessService } from './platform-access.service';
import { allMembershipsLocked } from './trial-lock.interceptor';
import { TenantAccessGuard } from './tenant-access.guard';
import { canManageBilling, isAdminRole, ADMIN_ROLES } from '../users/enums/tenant-role.enum';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

const tenants = [
  { id: 't1', name: 'Uno', slug: 'uno', isActive: true, planStatus: 'expired', trialEndsAt: new Date('2020-01-01') },
  { id: 't2', name: 'Dos', slug: 'dos', isActive: true, planStatus: 'active', trialEndsAt: null },
];
const repo = { find: jest.fn().mockResolvedValue(tenants) } as any;

describe('PlatformAccessService', () => {
  const service = new PlatformAccessService(repo);

  it('owner y soporte de plataforma entran a todas las cuentas; finanzas y lectura no', () => {
    expect(PlatformAccessService.grantsSupportAccess({ platformRole: 'platform_support' })).toBe(true);
    expect(PlatformAccessService.grantsSupportAccess({ platformRole: 'platform_owner' })).toBe(true);
    expect(PlatformAccessService.grantsSupportAccess({ isSuperAdmin: true })).toBe(true);
    expect(PlatformAccessService.grantsSupportAccess({ platformRole: 'platform_finance' })).toBe(false);
    expect(PlatformAccessService.grantsSupportAccess({ platformRole: 'platform_viewer' })).toBe(false);
    expect(PlatformAccessService.grantsSupportAccess({})).toBe(false);
    // Sin la verificación en dos pasos (dentro del plazo) no entra a las cuentas de clientes.
    expect(PlatformAccessService.grantsSupportAccess({ platformRole: 'platform_owner', twoFactorGrace: true } as any)).toBe(false);
    expect(PlatformAccessService.grantsSupportAccess({ platformRole: 'platform_support', twoFactorGrace: true } as any)).toBe(false);
  });

  it('agrega membresías virtuales support sin duplicar las propias', async () => {
    const own = [{ tenantId: 't2', role: 'admin' }];
    const res: any[] = await service.withSupportMemberships({ id: 'u1', platformRole: 'platform_support' }, own);
    expect(res).toHaveLength(2);
    const virtual = res.find((m) => m.tenantId === 't1');
    expect(virtual).toMatchObject({ role: 'support', virtual: true, status: 'active' });
    expect(res.find((m) => m.tenantId === 't2').role).toBe('admin');
  });

  it('no agrega nada a usuarios sin acceso de soporte', async () => {
    const own = [{ tenantId: 't2', role: 'agent' }];
    expect(await service.withSupportMemberships({ id: 'u2' }, own)).toEqual(own);
  });
});

describe('rol support dentro del tenant', () => {
  it('administra pero no compra y no recibe avisos de administrador', () => {
    expect(isAdminRole('support')).toBe(true);
    expect(canManageBilling('support')).toBe(false);
    expect(canManageBilling('admin')).toBe(true);
    expect(ADMIN_ROLES).not.toContain('support');
  });

  it('no puede comprar planes ni créditos', () => {
    const svc = Object.create(SubscriptionsService.prototype) as SubscriptionsService;
    const user = { tenantRoles: [{ tenantId: 't1', role: 'support' }] };
    expect(() => svc.assertCanBuy(user, 't1')).toThrow();
  });

  it('la prueba vencida no le bloquea las escrituras', () => {
    const expired = { planStatus: 'expired' as const, trialEndsAt: null };
    expect(allMembershipsLocked({ tenantRoles: [{ role: 'support', tenant: expired }] })).toBe(false);
    expect(allMembershipsLocked({ tenantRoles: [{ role: 'agent', tenant: expired }] })).toBe(true);

    const guard = new TenantAccessGuard();
    const ctx = (role: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            path: '/api/x',
            params: { tenantId: 't1' },
            query: {},
            body: {},
            user: { tenantRoles: [{ tenantId: 't1', role, tenant: expired }] },
          }),
        }),
      }) as any;
    expect(guard.canActivate(ctx('support'))).toBe(true);
    expect(() => guard.canActivate(ctx('admin'))).toThrow();
  });
});
