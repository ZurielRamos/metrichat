import { DataSource, QueryRunner } from 'typeorm';

/**
 * Crea índices funcionales para búsquedas case-insensitive eficientes.
 * Ejecutar una vez manualmente o en el onModuleInit del ETL.
 */
export async function createEtlIndexes(dataSource: DataSource): Promise<void> {
  const queryRunner = dataSource.createQueryRunner();
  try {
    // === UN SOLO JOB DE IMPORTACIÓN POR ARCHIVO ===
    // Si llegan dos peticiones de importar el mismo archivo (doble clic, reintento tras un
    // timeout, dos pestañas), la segunda choca aquí y no se carga el archivo dos veces.
    // El job de lectura de archivos grandes (parsing / awaiting_mapping) no cuenta.
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_import_jobs_file_run
      ON import_jobs (file_id)
      WHERE file_id IS NOT NULL AND status NOT IN ('parsing', 'awaiting_mapping', 'failed', 'cancelled')
    `);

    // Índice funcional para phone (LOWER TRIM) por tenant
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_tenant_phone_lower
      ON clients (tenant_id, LOWER(TRIM(phone)))
      WHERE phone IS NOT NULL
    `);

    // Índice funcional para email (LOWER TRIM) por tenant
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_tenant_email_lower
      ON clients (tenant_id, LOWER(TRIM(email)))
      WHERE email IS NOT NULL
    `);

    // Índice funcional para document_number por tenant
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_tenant_docnum_lower
      ON clients (tenant_id, LOWER(TRIM(document_number)))
      WHERE document_number IS NOT NULL
    `);

    // Índice funcional para full_name por tenant
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_tenant_fullname_lower
      ON clients (tenant_id, LOWER(TRIM(full_name)))
      WHERE full_name IS NOT NULL
    `);

    // Índice funcional para first_name por tenant
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_tenant_firstname_lower
      ON clients (tenant_id, LOWER(TRIM(first_name)))
      WHERE first_name IS NOT NULL
    `);

    // Índice GIN para búsquedas en custom_data
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_clients_custom_data_gin
      ON clients USING GIN (custom_data jsonb_path_ops)
      WHERE custom_data IS NOT NULL
    `);

    // === RESTRICCIÓN DE UNICIDAD (anti-duplicados) ===
    // Un contacto por (tenant, número completo). El número completo es el indicativo
    // (`country_code`) seguido del número nacional (`phone`), solo dígitos. Índice parcial
    // para que coincida con el ON CONFLICT del LOAD del ETL y con el find-or-create de chats.
    // La migración 017 reemplaza el índice anterior (que solo miraba `phone`) antes de que esto corra.
    //
    // Nota: NO se aplica unicidad por email a propósito. Una misma persona puede
    // tener dos contactos con el mismo email pero teléfonos distintos (p. ej.
    // dos líneas), y forzar email único los fusionaría incorrectamente. El
    // teléfono es el identificador confiable en este dominio (Colombia, +57).
    //
    // Requisito: la tabla no debe contener duplicados previos por
    // (tenant_id, LOWER(TRIM(phone))) o la creación fallará. Ya fue depurada.
    await uniqueIndex(queryRunner, 'uq_clients_tenant_phone', `
      CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_tenant_phone
      ON clients (
        tenant_id,
        (regexp_replace(COALESCE(country_code, ''), '\\D', '', 'g') || regexp_replace(phone, '\\D', '', 'g'))
      )
      WHERE phone IS NOT NULL AND phone <> ''
    `);

    // Un contacto por (tenant, email), sin distinguir mayúsculas ni espacios. Junto con el de
    // teléfono, garantiza en la BD que nunca haya dos contactos con el mismo teléfono o email,
    // venga de donde venga (formulario, API, plugin, importación, chats).
    await uniqueIndex(queryRunner, 'uq_clients_tenant_email', `
      CREATE UNIQUE INDEX IF NOT EXISTS uq_clients_tenant_email
      ON clients (tenant_id, LOWER(BTRIM(email)))
      WHERE email IS NOT NULL AND BTRIM(email) <> ''
    `);

  } finally {
    await queryRunner.release();
  }
}

/**
 * Crea un índice único sin frenar los demás si falla (p. ej. porque ya hay datos repetidos).
 * En ese caso deja en el log qué valores están repetidos para limpiarlos.
 */
async function uniqueIndex(queryRunner: QueryRunner, name: string, sql: string): Promise<void> {
  try {
    await queryRunner.query(sql);
  } catch (error) {
    console.error(`[ETL] No se pudo crear el índice único ${name}: ${(error as Error).message}`);
    if (name === 'uq_clients_tenant_email') {
      const dupes = await queryRunner.query(
        `SELECT tenant_id, LOWER(BTRIM(email)) AS email, COUNT(*)::int AS n FROM clients
         WHERE email IS NOT NULL AND BTRIM(email) <> '' GROUP BY 1, 2 HAVING COUNT(*) > 1 LIMIT 50`,
      ).catch(() => []);
      console.error(`[ETL] Emails repetidos que impiden el índice (máx. 50): ${JSON.stringify(dupes)}`);
    }
  }
}
