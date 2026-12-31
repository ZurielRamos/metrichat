import { DataSource } from 'typeorm';

/**
 * Permite el rol `support` en `user_tenants.role` (la restricción de la migración 001 solo aceptaba
 * owner, admin, agent y viewer). El acceso de soporte normal no usa filas: se deriva del rol de
 * plataforma. Idempotente.
 */
export async function addTenantSupportRole(ds: DataSource): Promise<void> {
  await ds.query(`ALTER TABLE user_tenants DROP CONSTRAINT IF EXISTS chk_user_tenants_role`);
  await ds.query(`
    ALTER TABLE user_tenants ADD CONSTRAINT chk_user_tenants_role
    CHECK (role IN ('owner', 'admin', 'agent', 'viewer', 'support'))
  `);
  console.log('[019] Restricción chk_user_tenants_role actualizada (incluye support)');
}
