import { DataSource } from 'typeorm';
import {
  ASSIGNMENT_FUNCTIONS_SQL,
  ASSIGNMENT_INDEXES_SQL,
  ASSIGNMENT_SCHEMA_SQL,
  ASSIGNMENT_TRIGGERS_SQL,
} from './015-conversation-assignment.sql';

const BATCH = 500;

/**
 * Asignación por conversación con historial (quién la atiende, de qué equipo, transferencias).
 * Ver el detalle del modelo en `015-conversation-assignment.sql.ts`.
 *
 * Igual que la 014: ejecutarla ANTES de arrancar la aplicación con las entidades nuevas, para que
 * los índices se creen sin bloquear escrituras. Es seguro repetirla.
 *
 * Rellenado: solo las conversaciones ABIERTAS de contactos con agente o equipo toman la asignación
 * actual del contacto, que es la que la aplicación les atribuye hoy. El periodo empieza en el
 * momento de la migración: no se inventa desde cuándo la tenían. Las resueltas quedan sin
 * asignación porque no se guardó quién las atendió.
 */
export async function addConversationAssignment(
  dataSource: DataSource,
  options: { concurrently?: boolean } = {},
): Promise<void> {
  const concurrently = options.concurrently ?? true;
  const [requires] = await dataSource.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'conversations' AND column_name = 'tenant_id') AS tenant,
            EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_conversations_timing_bi') AS timing`,
  );
  if (!requires?.tenant || !requires?.timing) {
    throw new Error(
      'La migración 015 requiere la 014. Ejecuta primero: run-migration.ts --only=014',
    );
  }

  console.log(
    '[Migration] 015 Asignación por conversación: esquema, funciones y triggers',
  );
  for (const sql of ASSIGNMENT_SCHEMA_SQL) await dataSource.query(sql);
  for (const sql of ASSIGNMENT_FUNCTIONS_SQL) await dataSource.query(sql);
  for (const sql of ASSIGNMENT_TRIGGERS_SQL) await dataSource.query(sql);

  await backfillOpenConversations(dataSource);

  console.log(
    `[Migration] 015 Índices${concurrently ? ' (CONCURRENTLY)' : ''}`,
  );
  for (const raw of ASSIGNMENT_INDEXES_SQL) {
    const sql = concurrently ? raw : raw.replace(' CONCURRENTLY', '');
    try {
      await dataSource.query(sql);
    } catch (err: any) {
      const name = /INDEX (?:CONCURRENTLY )?IF NOT EXISTS (\S+)/.exec(sql)?.[1];
      if (!name || !concurrently) throw err;
      console.warn(
        `[Migration] Índice ${name} falló (${err?.message}); se reintenta`,
      );
      await dataSource.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
      await dataSource.query(sql);
    }
  }
  console.log('[Migration] 015 completada');
}

/**
 * La actualización la hace el trigger de conversaciones (abre el periodo); aquí solo se le pide
 * por lotes, con el motivo `backfill`, para no tener una transacción gigante.
 */
async function backfillOpenConversations(
  dataSource: DataSource,
): Promise<void> {
  let done = 0;
  for (;;) {
    const updated: number = await dataSource.transaction(async (m) => {
      await m.query(
        `SELECT set_config('metrichat.assign_reason', 'backfill', true)`,
      );
      const [, count] = await m.query(
        `UPDATE conversations conv SET
           assigned_user_id = cl.assigned_to,
           assigned_team_id = COALESCE(cl.assigned_team_id, agent_single_team(cl.assigned_to, cl.tenant_id))
         FROM clients cl
         WHERE conv.id IN (
           SELECT c.id FROM conversations c JOIN clients k ON k.id = c.record_id
            WHERE c.status = 'open' AND c.assigned_user_id IS NULL AND c.assigned_team_id IS NULL
              AND (k.assigned_to IS NOT NULL OR k.assigned_team_id IS NOT NULL)
            LIMIT ${BATCH})
           AND cl.id = conv.record_id`,
      );
      return count ?? 0;
    });
    if (!updated) break;
    done += updated;
    console.log(`[Migration] 015 asignadas ${done} conversaciones abiertas`);
  }
}
