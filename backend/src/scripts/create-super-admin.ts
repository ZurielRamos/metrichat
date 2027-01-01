import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { retireMembershipsForPlatform, type RemovedMembership } from '../common/platform-membership';

dotenv.config();

/**
 * Crea (o promueve) un owner de plataforma: rol `platform_owner` (y `is_super_admin`, que las rutas
 * antiguas aún usan). Requiere que las tablas existan y la migración 018 (columna platform_role).
 *
 * Uso:
 *   npm run platform:owner -- --email=victor@metri.chat [--name="Victor"]
 *
 * - Si el usuario no existe, se crea activo. La contraseña se toma de ADMIN_PASSWORD; si no existe,
 *   se genera una aleatoria y se imprime una sola vez (también puede usar «¿Olvidaste tu contraseña?»).
 * - Si ya existe, no se toca su contraseña: solo se le da el rol y se activa. El equipo de la plataforma
 *   no pertenece a cuentas: sus membresías se retiran (reversible); si es el único propietario de una
 *   cuenta, no se hace nada.
 * - Como todo owner, debe configurar la verificación en dos pasos: el plazo de gracia empieza en su
 *   primer inicio de sesión y, mientras tanto, no tiene las acciones críticas.
 * - Queda registrado en admin_audit_logs (acción platform.role.set, autor «script»).
 */
async function run() {
  const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim() || email?.split('@')[0] || 'Owner';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('❌ Indica un email válido: --email=persona@metri.chat');
    process.exit(1);
  }

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'postgres',
  });
  await dataSource.initialize();
  console.log(`Base de datos: ${process.env.DB_HOST || 'localhost'}/${process.env.DB_NAME || 'postgres'}`);

  const qr = dataSource.createQueryRunner();
  await qr.connect();
  await qr.startTransaction();
  try {
    const [hasColumn] = await qr.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'platform_role'`,
    );
    if (!hasColumn) throw new Error('Falta la columna users.platform_role: corre primero la migración 018.');

    const existing: { id: string; platform_role: string | null; is_super_admin: boolean }[] = await qr.query(
      'SELECT id, platform_role, is_super_admin FROM users WHERE lower(email) = $1',
      [email],
    );

    let userId: string;
    let from: string | null = null;
    let password: string | null = null;
    let removed: RemovedMembership[] = [];
    if (existing.length > 0) {
      userId = existing[0].id;
      from = existing[0].platform_role ?? (existing[0].is_super_admin ? 'platform_owner' : null);
      if (from === 'platform_owner') {
        await qr.query('UPDATE users SET is_super_admin = true, is_active = true WHERE id = $1', [userId]);
        await qr.commitTransaction();
        console.log(`✅ ${email} ya era owner de plataforma (se dejó activo; contraseña sin cambios).`);
        return;
      }
      // El equipo de la plataforma no pertenece a cuentas: se retiran sus membresías (reversible).
      // Si es el único propietario de alguna cuenta se detiene todo (la transacción se revierte).
      removed = await retireMembershipsForPlatform(qr.manager, userId);
      // Recién promovido: el plazo para configurar la verificación empieza en su próximo inicio de sesión.
      await qr.query(
        `UPDATE users SET platform_role = 'platform_owner', is_super_admin = true, is_active = true,
         two_factor_grace_until = NULL, updated_at = now() WHERE id = $1`,
        [userId],
      );
    } else {
      const provided = process.env.ADMIN_PASSWORD;
      password = provided || randomBytes(12).toString('base64url');
      const hash = await bcrypt.hash(password, 10);
      const [row] = await qr.query(
        `INSERT INTO users (name, email, password, is_super_admin, platform_role, is_active, needs_password_setup, api_token)
         VALUES ($1, $2, $3, true, 'platform_owner', true, false, $4) RETURNING id`,
        [name, email, hash, randomBytes(32).toString('hex')],
      );
      userId = row.id;
      if (provided) password = null;
    }

    await qr.query(
      `INSERT INTO admin_audit_logs (admin_user_id, admin_email, action, target_type, target_id, target_label, metadata)
       VALUES ($1, 'script:create-super-admin', 'platform.role.set', 'user', $1, $2, $3)`,
      [userId, email, JSON.stringify({ from, to: 'platform_owner', created: existing.length === 0, ...(removed.length ? { removedMemberships: removed } : {}) })],
    );
    await qr.commitTransaction();

    console.log(existing.length > 0 ? `✅ ${email} ahora es owner de plataforma.` : `✅ Owner de plataforma creado: ${email}`);
    if (removed.length) console.log(`   Salió de ${removed.length} cuenta(s): ${removed.map((r) => r.tenantName).join(', ')} (el equipo de la plataforma no pertenece a cuentas).`);
    if (password) console.log(`   Contraseña generada (guárdala, no se vuelve a mostrar): ${password}`);
    console.log('   Al iniciar sesión deberá configurar la verificación en dos pasos.');
  } catch (err) {
    await qr.rollbackTransaction();
    throw err;
  } finally {
    await qr.release();
    await dataSource.destroy();
  }
}

run().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
