import { DataSource } from 'typeorm';

/**
 * Roles de plataforma: agrega `users.platform_role` y convierte a los super admins actuales
 * en `platform_owner`. `is_super_admin` se conserva (equivale a platform_owner).
 *
 * Idempotente y reversible (la columna se puede borrar sin perder `is_super_admin`).
 */
export async function addPlatformRoles(ds: DataSource): Promise<void> {
  await ds.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS platform_role varchar(30)`);
  await ds.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_platform_role_check`);
  await ds.query(`
    ALTER TABLE users ADD CONSTRAINT users_platform_role_check
    CHECK (platform_role IS NULL OR platform_role IN ('platform_owner', 'platform_finance', 'platform_support', 'platform_viewer'))
  `);
  const res = await ds.query(
    `UPDATE users SET platform_role = 'platform_owner' WHERE is_super_admin = true AND platform_role IS NULL`,
  );
  console.log(`[018] Super admins convertidos a platform_owner: ${Array.isArray(res) ? (res[1] ?? 0) : 0}`);
}
