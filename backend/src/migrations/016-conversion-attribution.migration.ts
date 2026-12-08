import { DataSource } from 'typeorm';
import {
  ATTRIBUTION_BACKFILL_SQL,
  ATTRIBUTION_CONTACT_EVENTS_SQL,
  ATTRIBUTION_INDEXES_SQL,
  ATTRIBUTION_SCHEMA_SQL,
} from './016-conversion-attribution.sql';

const BATCH = 1000;

/**
 * Atribución de conversiones: toque → conversión → envío, con campaña, conversación y agente.
 * Ver el modelo en `016-conversion-attribution.sql.ts`.
 *
 * Ejecutarla ANTES de arrancar la aplicación con las entidades nuevas (los índices se crean sin
 * bloquear escrituras). Requiere la 015 (`conversations.assigned_user_id`). Es seguro repetirla.
 */
export async function addConversionAttribution(
  dataSource: DataSource,
  options: { concurrently?: boolean } = {},
): Promise<void> {
  const concurrently = options.concurrently ?? true;
  const [requires] = await dataSource.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'conversations' AND column_name = 'assigned_user_id') AS ok`,
  );
  if (!requires?.ok) {
    throw new Error(
      'La migración 016 requiere la 015. Ejecuta primero: run-migration.ts --only=014,015',
    );
  }

  console.log('[Migration] 016 Atribución de conversiones: esquema');
  for (const sql of ATTRIBUTION_SCHEMA_SQL) await dataSource.query(sql);

  console.log(
    '[Migration] 016 Rellenando toques (anuncio, campaña, conversación)',
  );
  for (const sql of ATTRIBUTION_BACKFILL_SQL) await dataSource.query(sql);

  let done = 0;
  for (;;) {
    const [, count] = await dataSource.query(ATTRIBUTION_CONTACT_EVENTS_SQL, [
      BATCH,
    ]);
    if (!count) break;
    done += count;
    console.log(`[Migration] 016 atribuidas ${done} conversiones existentes`);
  }

  console.log(
    `[Migration] 016 Índices${concurrently ? ' (CONCURRENTLY)' : ''}`,
  );
  for (const raw of ATTRIBUTION_INDEXES_SQL) {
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
  console.log('[Migration] 016 completada');
}
