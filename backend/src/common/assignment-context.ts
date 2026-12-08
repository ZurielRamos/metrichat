import { DataSource, EntityManager } from 'typeorm';

export interface AssignmentContext {
  /** Por qué cambia la asignación, p. ej. contact_assignment | flow. */
  reason: string;
  actorType?: 'user' | 'flow' | 'system';
  /** Id (uuid) de quien hizo el cambio. Otros valores se ignoran. */
  actorId?: string | null;
}

/**
 * Ejecuta `fn` en una transacción donde los triggers de asignación (migración 015) saben por qué
 * y quién cambia la asignación. Las variables son locales a la transacción (`set_config(..., true)`):
 * no se filtran a otras consultas de la misma conexión del pool.
 */
export async function withAssignmentContext<T>(
  dataSource: DataSource,
  ctx: AssignmentContext,
  fn: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  return dataSource.transaction(async (manager) => {
    await manager.query(
      `SELECT set_config('metrichat.assign_reason', $1, true),
              set_config('metrichat.assign_actor_type', $2, true),
              set_config('metrichat.assign_actor_id', $3, true)`,
      [ctx.reason, ctx.actorType ?? '', ctx.actorId ?? ''],
    );
    return fn(manager);
  });
}
