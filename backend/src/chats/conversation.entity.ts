import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Inbox } from './inbox.entity';
import { ClientRecord } from '../records/record.entity';
import type { ConversationFlowState } from '../conversation-flows/conversation-flow.entity';

@Entity('conversations')
@Index(['inboxId'])
@Index(['contactId'])
// Reportes por cuenta sin pasar por `inboxes`. Solo incluyen columnas que casi no cambian:
// así los UPDATE que hace cada mensaje siguen siendo «HOT» (no reescriben índices).
@Index('idx_conversations_tenant_status', ['tenantId', 'status'])
@Index('idx_conversations_tenant_created', ['tenantId', 'createdAt'])
// Conversaciones por recalcular (ver `ConversationTimingService`): casi siempre vacío.
@Index('idx_conversations_stats_dirty', ['id'], { where: '"stats_dirty" = true' })
// Carga de trabajo actual por agente y por equipo.
@Index('idx_conversations_tenant_assignee', ['tenantId', 'assignedUserId'])
@Index('idx_conversations_tenant_team', ['tenantId', 'assignedTeamId'])
export class Conversation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'inbox_id', type: 'uuid' })
  inboxId: string;

  @ManyToOne(() => Inbox, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'inbox_id' })
  inbox: Inbox;

  // Link to client record
  @Column({ name: 'record_id', type: 'uuid', nullable: true })
  recordId: string | null;

  @ManyToOne(() => ClientRecord, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'record_id' })
  record: ClientRecord | null;

  // External contact identifier (phone for WA, PSID for Messenger, IGSID for IG)
  @Column({ name: 'contact_id', type: 'varchar' })
  contactId: string;

  @Column({ name: 'contact_name', type: 'varchar', nullable: true })
  contactName: string | null;

  @Column({ name: 'contact_avatar', type: 'varchar', nullable: true })
  contactAvatar: string | null;

  // open | resolved | archived  ('closed' es alias legado de 'resolved')
  @Column({ type: 'varchar', length: 20, default: 'open' })
  status: string;

  // Last message snippet for preview
  @Column({ name: 'last_message', type: 'text', nullable: true })
  lastMessage: string | null;

  @Column({ name: 'last_message_at', type: 'timestamptz', nullable: true })
  lastMessageAt: Date | null;

  // Source of the last message: null | 'campaign' | 'manual' | 'api'
  @Column({ name: 'last_message_source', type: 'varchar', length: 20, nullable: true, default: null })
  lastMessageSource: string | null;

  @Column({ name: 'unread_count', type: 'integer', default: 0 })
  unreadCount: number;

  // Label IDs assigned to this conversation
  @Column({ name: 'label_ids', type: 'jsonb', nullable: true, default: [] })
  labelIds: string[];

  /** Whether this conversation's contact has active ad tracking events */
  @Column({ name: 'has_ad_tracking', type: 'boolean', default: false })
  hasAdTracking: boolean;

  /** Ad platform of the linked tracking event: meta | google | tiktok | linkedin | organic */
  @Column({ name: 'ad_platform', type: 'varchar', length: 20, nullable: true })
  adPlatform: string | null;

  // Control de la automatización (flujos): active | paused | handed_off
  @Column({ name: 'bot_status', type: 'varchar', length: 20, default: 'active' })
  botStatus: string;

  /** @deprecated Estado del bot secuencial (módulo eliminado). Se conserva la columna; ya no se usa. */
  @Column({ name: 'bot_flow_state', type: 'jsonb', nullable: true })
  botFlowState: Record<string, any> | null;

  /** @deprecated Consentimiento del bot (módulo eliminado). Se conserva la columna; ya no se usa. */
  @Column({ name: 'bot_consent_given', type: 'boolean', default: false })
  botConsentGiven: boolean;

  // Flujo conversacional en curso (nodo que espera respuesta). null = ninguno.
  @Column({ name: 'flow_state', type: 'jsonb', nullable: true })
  flowState: ConversationFlowState | null;

  // Variables recogidas por los flujos en esta conversación (persisten entre flujos).
  @Column({ name: 'flow_variables', type: 'jsonb', nullable: true })
  flowVariables: Record<string, string> | null;

  // ── Tiempos de atención ────────────────────────────────────────────────
  // Los mantiene la base de datos (triggers de la migración 014) cada vez que entra o sale un
  // mensaje, por eso no se insertan ni se actualizan desde la aplicación (`insert/update: false`):
  // un `save()` con la conversación cargada antes del mensaje no debe pisarlos con valores viejos.

  /** Cuenta dueña de la conversación (copiada del canal). */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true, insert: false, update: false })
  tenantId: string | null;

  /** Primer mensaje del contacto. */
  @Column({ name: 'first_inbound_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  firstInboundAt: Date | null;

  /** Último mensaje del contacto. */
  @Column({ name: 'last_inbound_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  lastInboundAt: Date | null;

  /** Última respuesta enviada (agente, bot, flujo o automatización). Las campañas no cuentan. */
  @Column({ name: 'last_response_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  lastResponseAt: Date | null;

  /** Desde cuándo el contacto espera respuesta (null = nadie espera). */
  @Column({ name: 'awaiting_reply_since', type: 'timestamptz', nullable: true, insert: false, update: false })
  awaitingReplySince: Date | null;

  /** Primera respuesta a un mensaje del contacto, de quien sea. */
  @Column({ name: 'first_response_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  firstResponseAt: Date | null;

  /** Quién respondió primero: agent | app | bot | flow | automation. */
  @Column({ name: 'first_response_kind', type: 'varchar', length: 20, nullable: true, insert: false, update: false })
  firstResponseKind: string | null;

  @Column({ name: 'first_response_user_id', type: 'uuid', nullable: true, insert: false, update: false })
  firstResponseUserId: string | null;

  /** Primera respuesta de una persona (agente en la plataforma o desde la app del celular). */
  @Column({ name: 'first_human_response_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  firstHumanResponseAt: Date | null;

  @Column({ name: 'first_human_response_user_id', type: 'uuid', nullable: true, insert: false, update: false })
  firstHumanResponseUserId: string | null;

  /** Cuándo se resolvió (null mientras esté abierta; se borra al reabrir). */
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  resolvedAt: Date | null;

  // ── Asignación ────────────────────────────────────────────────────────
  // Quién atiende la conversación ahora. La mantiene la base de datos (migración 015) a partir de
  // la asignación del contacto y de quién responde; el historial está en `conversation_assignments`.

  @Column({ name: 'assigned_user_id', type: 'uuid', nullable: true, insert: false, update: false })
  assignedUserId: string | null;

  @Column({ name: 'assigned_team_id', type: 'uuid', nullable: true, insert: false, update: false })
  assignedTeamId: string | null;

  /** Desde cuándo la tiene el agente o equipo actual. */
  @Column({ name: 'assigned_at', type: 'timestamptz', nullable: true, insert: false, update: false })
  assignedAt: Date | null;

  /** true si entró un mensaje fuera de orden (p. ej. historial importado): hay que recalcular. */
  @Column({ name: 'stats_dirty', type: 'boolean', default: false, insert: false, update: false })
  statsDirty: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
