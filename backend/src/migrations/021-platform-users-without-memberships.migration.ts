import { DataSource } from 'typeorm';
import { installPlatformMembershipTrigger } from '../common/platform-membership';

/**
 * 021 — El equipo de la plataforma no pertenece a cuentas.
 *
 * Los usuarios con rol de plataforma (o `is_super_admin`) entran a las cuentas como soporte, con
 * membresías virtuales. Esta migración retira sus membresías reales que queden activas o pendientes
 * (status = 'removed': reversible) e instala el trigger que impide volver a crearlas.
 *
 * Sin `--apply` solo muestra el reporte. Con `--apply` escribe, en una transacción. Las cuentas donde
 * esa persona es el único propietario activo NO se tocan: se listan para asignar otro propietario.
 *
 *   npx ts-node -r tsconfig-paths/register src/migrations/run-migration.ts --only=021
 *   npx ts-node -r tsconfig-paths/register src/migrations/run-migration.ts --only=021 --apply
 */
export async function platformUsersWithoutMemberships(ds: DataSource): Promise<void> {
  const apply = process.argv.includes('--apply');
  console.log(`[Migration] 021 Equipo de la plataforma sin membresías (${apply ? 'APLICAR' : 'SIMULACIÓN, no escribe'})`);

  const rows: {
    id: string;
    email: string;
    platform_role: string | null;
    tenant: string;
    slug: string;
    role: string;
    status: string;
    other_owners: number;
  }[] = await ds.query(`
    SELECT ut.id, u.email, COALESCE(u.platform_role, CASE WHEN u.is_super_admin THEN 'platform_owner' END) AS platform_role,
           t.name AS tenant, t.slug, ut.role, ut.status,
           (SELECT COUNT(*)::int FROM user_tenants o
             WHERE o.tenant_id = ut.tenant_id AND o.user_id <> ut.user_id AND o.role = 'owner' AND o.status = 'active') AS other_owners
      FROM user_tenants ut
      JOIN users u ON u.id = ut.user_id
      JOIN tenants t ON t.id = ut.tenant_id
     WHERE ut.status IN ('active', 'pending') AND (u.platform_role IS NOT NULL OR u.is_super_admin = true)
     ORDER BY u.email, t.name`);

  const blocked = rows.filter((r) => r.role === 'owner' && r.status === 'active' && r.other_owners === 0);
  const toRetire = rows.filter((r) => !blocked.includes(r));

  if (rows.length === 0) {
    console.log('[Migration] 021 Ningún usuario de la plataforma tiene membresías. Nada que retirar.');
  } else {
    console.log(`[Migration] 021 Membresías del equipo de la plataforma: ${rows.length}`);
    for (const r of rows) {
      const mark = blocked.includes(r) ? 'NO SE TOCA (único propietario)' : 'se retira';
      console.log(`   - ${r.email} (${r.platform_role}) en «${r.tenant}» /${r.slug}: ${r.role}, ${r.status} → ${mark}`);
    }
  }

  if (!apply) {
    console.log('[Migration] 021 Simulación terminada. Ejecuta con --apply para retirar las membresías e instalar el trigger.');
    return;
  }

  await ds.transaction(async (m) => {
    if (toRetire.length > 0) {
      await m.query(`UPDATE user_tenants SET status = 'removed' WHERE id = ANY($1::uuid[])`, [toRetire.map((r) => r.id)]);
    }
    await installPlatformMembershipTrigger(m);
  });
  console.log(`[Migration] 021 Retiradas: ${toRetire.length}. Trigger trg_user_tenants_no_platform instalado.`);
  if (blocked.length > 0) {
    console.log(`[Migration] 021 Pendientes (${blocked.length}): asigna otro propietario en esas cuentas y vuelve a ejecutar.`);
  }
}
