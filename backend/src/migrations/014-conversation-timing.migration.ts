import { DataSource } from 'typeorm';
import {
  TIMING_FUNCTIONS_SQL,
  TIMING_INDEXES_SQL,
  TIMING_SCHEMA_SQL,
  TIMING_TRIGGERS_SQL,
} from './014-conversation-timing.sql';

const BATCH = 500;

/**
 * Tiempos de atención de las conversaciones:
 *  - columnas con la primera respuesta, quién espera respuesta, fecha de resolución...;
 *  - `tenant_id` en conversaciones y mensajes (reportes por cuenta sin joins);
 *  - historial de cambios de estado en `conversation_events`;
 *  - triggers que lo mantienen al día en cualquier camino de escritura;
 *  - rellenado de lo que ya existe y los índices.
 *
 * Ejecutar con el runner de migraciones ANTES de arrancar la aplicación con las entidades nuevas:
 * así los índices se crean con CONCURRENTLY (sin bloquear mensajes) y `synchronize` ya los
 * encuentra. Si la aplicación arranca primero, `synchronize` crea columnas e índices por su cuenta
 * (rápido en tablas pequeñas, bloquea escrituras en tablas grandes) y la migración completa el resto.
 *
 * Es seguro repetirla: cada paso es idempotente y el rellenado solo toca conversaciones sin cuenta.
 */
export async function addConversationTiming(
  dataSource: DataSource,
  /**
   * Con `false` los índices se crean sin CONCURRENTLY. Solo para pruebas: CONCURRENTLY espera a que
   * terminen todas las transacciones abiertas, y en una base compartida por varias suites se bloquea.
   */
  options: { concurrently?: boolean } = {},
): Promise<void> {
  const concurrently = options.concurrently ?? true;
  console.log('[Migration] 014 Tiempos de atención: esquema, funciones y triggers');
  for (const sql of TIMING_SCHEMA_SQL) await dataSource.query(sql);
  for (const sql of TIMING_FUNCTIONS_SQL) await dataSource.query(sql);
  // Los triggers van antes del rellenado: así ningún mensaje nuevo queda sin registrar mientras tanto.
  for (const sql of TIMING_TRIGGERS_SQL) await dataSource.query(sql);

  await backfillConversationTiming(dataSource);

  console.log(`[Migration] 014 Índices${concurrently ? ' (CONCURRENTLY)' : ''}`);
  for (const raw of TIMING_INDEXES_SQL) {
    const sql = concurrently ? raw : raw.replace(' CONCURRENTLY', '');
    try {
      await dataSource.query(sql);
    } catch (err: any) {
      // Un CREATE INDEX CONCURRENTLY interrumpido deja un índice inválido: se borra y se reintenta.
      const name = /INDEX (?:CONCURRENTLY )?IF NOT EXISTS (\S+)/.exec(sql)?.[1];
      if (!name || !concurrently) throw err;
      console.warn(`[Migration] Índice ${name} falló (${err?.message}); se reintenta`);
      await dataSource.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
      await dataSource.query(sql);
    }
  }
  // Un índice interrumpido puede quedar «inválido» sin dar error: se avisa.
  const invalid: Array<{ relname: string }> = await dataSource.query(
    `SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
      WHERE NOT i.indisvalid AND c.relname LIKE 'idx\\_%'`,
  );
  if (invalid.length) {
    console.warn(`[Migration] Índices inválidos (elimínalos y vuelve a ejecutar): ${invalid.map((r) => r.relname).join(', ')}`);
  }
  console.log('[Migration] 014 completada');
}

/**
 * Rellena `tenant_id` de conversaciones y mensajes y calcula los tiempos de las conversaciones
 * que ya existían. Va por lotes de conversaciones (cada lote es su propia transacción) para no
 * bloquear la base ni crear una transacción gigante. «Sin cuenta» marca lo que falta por procesar.
 */
async function backfillConversationTiming(dataSource: DataSource): Promise<void> {
  let done = 0;
  for (;;) {
    const rows: Array<{ id: string }> = await dataSource.query(
      `SELECT id FROM conversations WHERE tenant_id IS NULL LIMIT ${BATCH}`,
    );
    if (!rows.length) break;
    const ids = rows.map((r) => r.id);

    const [, updatedConversations] = await dataSource.query(
      `UPDATE conversations c SET tenant_id = i.tenant_id
         FROM inboxes i WHERE i.id = c.inbox_id AND c.id = ANY($1::uuid[])`,
      [ids],
    );
    if (!updatedConversations) {
      // Conversaciones cuyo canal no tiene cuenta: no se pueden rellenar y repetirían el lote para siempre.
      console.warn(`[Migration] ${ids.length} conversaciones sin cuenta; se omite el rellenado de ese lote`);
      break;
    }
    // Las conversaciones anteriores a esta migración solo tienen su apertura (fecha exacta). Sus cambios
    // de estado pasados no se guardaron, y la fecha de resolución no se inventa: queda vacía.
    await dataSource.query(
      `INSERT INTO conversation_events (id, tenant_id, conversation_id, inbox_id, type, to_value, created_at)
         SELECT gen_random_uuid(), c.tenant_id, c.id, c.inbox_id, 'opened', 'open', c.created_at
           FROM conversations c
          WHERE c.id = ANY($1::uuid[])
            AND NOT EXISTS (SELECT 1 FROM conversation_events e WHERE e.conversation_id = c.id AND e.type = 'opened')`,
      [ids],
    );
    await dataSource.query(
      `UPDATE messages m SET tenant_id = c.tenant_id
         FROM conversations c WHERE m.conversation_id = c.id AND c.id = ANY($1::uuid[])`,
      [ids],
    );
    await dataSource.query(`SELECT conversation_recompute_stats(id) FROM unnest($1::uuid[]) AS id`, [ids]);

    done += ids.length;
    console.log(`[Migration] 014 rellenadas ${done} conversaciones`);
    if (updatedConversations < ids.length) break;
  }
}
