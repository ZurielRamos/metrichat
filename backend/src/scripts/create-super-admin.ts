import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

dotenv.config();

/**
 * Crea (o promueve) un usuario superadmin. Requiere que las tablas existan:
 * arranca el backend al menos una vez (TypeORM synchronize las crea).
 *
 * Uso:
 *   npx ts-node -r tsconfig-paths/register src/scripts/create-super-admin.ts \
 *     --email=admin@metri.chat [--name="Admin"]
 *
 * La contraseña se toma de ADMIN_PASSWORD; si no existe, se genera una aleatoria
 * y se imprime una sola vez. Si el usuario ya existe, no se toca su contraseña:
 * solo se marca como superadmin y activo.
 */
async function run() {
  const arg = (name: string) =>
    process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

  const email = arg('email')?.trim().toLowerCase();
  const name = arg('name')?.trim() || 'Admin';
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('❌ Indica un email válido: --email=admin@metri.chat');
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

  try {
    const existing = await dataSource.query(
      'SELECT id, is_super_admin FROM users WHERE lower(email) = $1',
      [email],
    );

    if (existing.length > 0) {
      await dataSource.query(
        'UPDATE users SET is_super_admin = true, is_active = true WHERE id = $1',
        [existing[0].id],
      );
      console.log(`✅ ${email} ya existía: marcado como superadmin y activo (contraseña sin cambios).`);
      return;
    }

    const provided = process.env.ADMIN_PASSWORD;
    const password = provided || randomBytes(12).toString('base64url');
    const hash = await bcrypt.hash(password, 10);

    await dataSource.query(
      `INSERT INTO users (name, email, password, is_super_admin, is_active, needs_password_setup, api_token)
       VALUES ($1, $2, $3, true, true, false, $4)`,
      [name, email, hash, randomBytes(32).toString('hex')],
    );

    console.log(`✅ Superadmin creado: ${email}`);
    if (!provided) console.log(`   Contraseña generada (guárdala, no se vuelve a mostrar): ${password}`);
  } finally {
    await dataSource.destroy();
  }
}

run().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
