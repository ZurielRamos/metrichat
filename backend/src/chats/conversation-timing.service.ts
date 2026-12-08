import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';

export type TimingActor = { type: 'user' | 'flow' | 'bot' | 'system'; id?: string | null };

/**
 * Apoyo a los tiempos de atención de las conversaciones. Lo esencial lo hace la base de datos
 * (triggers de la migración 014); este servicio cubre lo que un trigger no puede:
 *
 *  - recalcular una conversación cuando entran mensajes fuera de orden (historial importado);
 *  - atribuir a una persona o a un flujo el último cambio de estado, que la base de datos solo
 *    conoce como «alguien cambió el estado»;
 *  - reparar las conversaciones marcadas `stats_dirty`.
 *
 * Nada de esto debe romper el chat: si falla (por ejemplo, la migración aún no se ejecutó),
 * se registra una advertencia y se sigue.
 */
@Injectable()
export class ConversationTimingService {
  private readonly logger = new Logger(ConversationTimingService.name);
  private readonly sweepEnabled: boolean;

  constructor(
    private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.sweepEnabled = config.get<string>('ENABLE_SCHEDULER', 'false') === 'true';
  }

  /** Recalcula desde cero los tiempos de una conversación a partir de sus mensajes. */
  async recompute(conversationId: string): Promise<void> {
    try {
      await this.dataSource.query('SELECT conversation_recompute_stats($1)', [conversationId]);
    } catch (err: any) {
      this.logger.warn(`No se pudieron recalcular los tiempos de ${conversationId}: ${err?.message}`);
    }
  }

  /**
   * Atribuye el último cambio (de estado o de automatización) sin autor de la conversación.
   * Se llama justo después de guardar el cambio, en los lugares donde se sabe quién lo hizo.
   */
  async attributeLastChange(
    conversationId: string,
    type: 'status_changed' | 'bot_status_changed',
    actor: TimingActor,
  ): Promise<void> {
    try {
      await this.dataSource.query(
        `UPDATE conversation_events SET actor_type = $3, actor_id = $4
          WHERE id = (SELECT id FROM conversation_events
                       WHERE conversation_id = $1 AND type = $2 AND actor_type IS NULL
                       ORDER BY created_at DESC LIMIT 1)`,
        [conversationId, type, actor.type, actor.id ?? null],
      );
    } catch (err: any) {
      this.logger.warn(`No se pudo atribuir el cambio de ${conversationId}: ${err?.message}`);
    }
  }

  /** Recalcula las conversaciones marcadas como desfasadas. Devuelve cuántas reparó. */
  async recomputeDirty(limit = 200): Promise<number> {
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT id FROM conversations WHERE stats_dirty = true LIMIT $1`,
      [limit],
    );
    for (const { id } of rows) await this.recompute(id);
    return rows.length;
  }

  /** Cada 5 minutos, solo con el planificador activo (igual que las campañas). */
  @Cron('0 */5 * * * *')
  async sweepDirty(): Promise<void> {
    if (!this.sweepEnabled) return;
    try {
      const fixed = await this.recomputeDirty();
      if (fixed) this.logger.log(`Tiempos recalculados en ${fixed} conversaciones`);
    } catch (err: any) {
      this.logger.warn(`Barrido de tiempos falló: ${err?.message}`);
    }
  }
}
