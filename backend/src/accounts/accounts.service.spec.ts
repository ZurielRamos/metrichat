import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AccountsService } from './accounts.service';

const ID = '7b0f3c1e-2a4d-4c8e-9f10-1a2b3c4d5e6f';
const actor = { id: 'a1', email: 'owner@metri.chat', name: 'Owner' };

function setup(tenant: Record<string, unknown> | null, seats = 0) {
  const repo = {
    findOne: jest.fn().mockResolvedValue(tenant ? { ...tenant } : null),
    save: jest.fn().mockImplementation(async (t) => t),
    update: jest.fn().mockResolvedValue(undefined),
    softRemove: jest.fn().mockResolvedValue(undefined),
    query: jest.fn().mockImplementation(async (sql: string) => (sql.includes('AS n FROM user_tenants') ? [{ n: seats }] : [])),
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const tenantAudit = { log: jest.fn().mockResolvedValue(undefined) };
  const access = { invalidate: jest.fn() };
  const service = new AccountsService(repo as any, audit as any, tenantAudit as any, access as any);
  // La ficha completa no es el objeto de estas pruebas.
  jest.spyOn(service, 'overview').mockResolvedValue({} as any);
  return { service, repo, audit, tenantAudit, access };
}

describe('AccountsService', () => {
  const base = { id: ID, name: 'Acme Salud', slug: 'acme', isActive: true, isDev: false, maxAgents: 5 };

  it('exige motivo para inhabilitar', async () => {
    const { service, repo } = setup(base);
    await expect(service.setActive(ID, false, 'no', actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('inhabilita, invalida el acceso de soporte y audita con el motivo', async () => {
    const { service, repo, audit, access } = setup(base);
    await service.setActive(ID, false, 'Pedido del cliente', actor);
    expect(repo.update).toHaveBeenCalledWith({ id: ID }, { isActive: false });
    expect(access.invalidate).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'tenant.deactivated', metadata: { reason: 'Pedido del cliente' } }));
  });

  it('no elimina una cuenta activa', async () => {
    const { service, repo } = setup(base);
    await expect(service.remove(ID, { confirmName: 'Acme Salud', reason: 'Cierre del contrato' }, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(repo.softRemove).not.toHaveBeenCalled();
  });

  it('no elimina si el nombre de confirmación no coincide', async () => {
    const { service, repo } = setup({ ...base, isActive: false });
    await expect(service.remove(ID, { confirmName: 'acme salud', reason: 'Cierre del contrato' }, actor)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.softRemove).not.toHaveBeenCalled();
  });

  it('elimina (borrado lógico) una cuenta inhabilitada con nombre y motivo', async () => {
    const { service, repo, audit } = setup({ ...base, isActive: false });
    await service.remove(ID, { confirmName: ' Acme Salud ', reason: 'Cierre del contrato' }, actor);
    expect(repo.softRemove).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'tenant.delete' }));
  });

  it('no baja el cupo por debajo de los usuarios que ya tiene', async () => {
    const { service, repo } = setup(base, 4);
    await expect(service.update(ID, { maxAgents: 3 }, actor)).rejects.toThrow('ya tiene 4 usuarios');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('audita solo lo que cambió', async () => {
    const { service, audit } = setup(base, 1);
    await service.update(ID, { name: 'Acme Salud', maxAgents: 8, isDev: false }, actor);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ metadata: { changes: { maxAgents: { from: 5, to: 8 } } } }));
  });

  it('no registra nada si no hay cambios', async () => {
    const { service, audit, repo } = setup(base);
    await service.update(ID, { name: 'Acme Salud' }, actor);
    expect(repo.save).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('rechaza valores inválidos', async () => {
    const { service } = setup(base);
    await expect(service.update(ID, { maxAgents: 2.5 }, actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(ID, { isDev: 'si' }, actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.update(ID, { name: ' ' }, actor)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('la entrada de soporte exige motivo y cuenta activa, y queda en ambas auditorías', async () => {
    const inactive = setup({ ...base, isActive: false });
    await expect(inactive.service.supportEntry(ID, 'Ticket #42', actor)).rejects.toBeInstanceOf(ConflictException);

    const { service, audit, tenantAudit } = setup(base);
    await expect(service.supportEntry(ID, '', actor)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.supportEntry(ID, 'Ticket #42', actor)).resolves.toEqual({ slug: 'acme' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'tenant.support_entered' }));
    expect(tenantAudit.log).toHaveBeenCalledWith(expect.objectContaining({ tenantId: ID, viaPlatform: true, action: 'platform.support_entered', metadata: { reason: 'Ticket #42' } }));
  });

  it('cuenta inexistente o id inválido: 404', async () => {
    const { service } = setup(null);
    await expect(service.setActive(ID, true, 'Reactivación', actor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.setActive('x', true, 'Reactivación', actor)).rejects.toBeInstanceOf(NotFoundException);
  });
});
