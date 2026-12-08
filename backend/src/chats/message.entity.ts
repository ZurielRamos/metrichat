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
import { Conversation } from './conversation.entity';
import { User } from '../users/user.entity';

@Entity('messages')
@Index(['conversationId', 'createdAt'])
// Reportes por cuenta y rango de fechas sin recorrer conversaciones ni canales.
@Index('idx_messages_tenant_created', ['tenantId', 'createdAt'])
// Actividad por agente (solo mensajes escritos por una persona de la plataforma).
@Index('idx_messages_tenant_sender_created', ['tenantId', 'senderId', 'createdAt'], { where: '"sender_id" IS NOT NULL' })
// Sincronización incremental de la app móvil (mensajes nuevos y cambios de estado).
@Index(['updatedAt'])
// Idempotencia de envíos: un mismo clientMessageId no puede crear dos mensajes.
@Index(['conversationId', 'clientMessageId'], {
  unique: true,
  where: '"client_message_id" IS NOT NULL',
})
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  /** Cuenta dueña del mensaje. La rellena un trigger desde la conversación (migración 014). */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true, insert: false, update: false })
  tenantId: string | null;

  /**
   * Solo respuestas (salientes que contestan al contacto): cuánto tardaron desde que el contacto
   * quedó esperando. Null si nadie esperaba (mensaje de seguimiento) o no es una respuesta.
   */
  @Column({ name: 'reply_latency_ms', type: 'integer', nullable: true, insert: false, update: false })
  replyLatencyMs: number | null;

  /** Quién envió la respuesta: agent | app | bot | flow | automation. Null si no es una respuesta. */
  @Column({ name: 'responder_kind', type: 'varchar', length: 20, nullable: true, insert: false, update: false })
  responderKind: string | null;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;

  // Who sent this outbound message (null for inbound)
  @Column({ name: 'sender_id', type: 'uuid', nullable: true })
  senderId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'sender_id' })
  sender: User | null;

  // inbound | outbound
  @Column({ type: 'varchar', length: 10 })
  direction: string;

  // text | image | video | audio | document | sticker | location | template
  @Column({ name: 'message_type', type: 'varchar', length: 20, default: 'text' })
  messageType: string;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  // For media messages
  @Column({ name: 'media_url', type: 'text', nullable: true })
  mediaUrl: string | null;

  @Column({ name: 'media_mime_type', type: 'varchar', nullable: true })
  mediaMimeType: string | null;

  // External message ID from Meta
  @Column({ name: 'external_id', type: 'varchar', nullable: true })
  externalId: string | null;

  // Reply context — references another message's external_id
  @Column({ name: 'reply_to_external_id', type: 'varchar', nullable: true })
  replyToExternalId: string | null;

  // Plantilla de WhatsApp enviada (messageType 'template'): la usan los
  // disparadores «Respuesta a plantilla» de los flujos.
  @Column({ name: 'template_name', type: 'varchar', length: 512, nullable: true })
  templateName: string | null;

  // Campaña que envió este mensaje (para su «Flujo al responder»)
  @Column({ name: 'campaign_id', type: 'uuid', nullable: true })
  campaignId: string | null;

  // Flujo que se inicia cuando el contacto responda a esta plantilla (inicio
  // manual, por automatización o por API con la ventana de 24 h cerrada).
  @Column({ name: 'reply_flow_id', type: 'uuid', nullable: true })
  replyFlowId: string | null;

  // Origen de ese inicio: manual | automation | api
  @Column({ name: 'reply_flow_source', type: 'varchar', length: 24, nullable: true })
  replyFlowSource: string | null;

  // sent | delivered | read | failed
  @Column({ type: 'varchar', length: 20, default: 'sent' })
  status: string;

  // Origin of the message: manual | campaign | automation | api
  @Column({ type: 'varchar', length: 20, nullable: true, default: null })
  source: string | null;

  /** @deprecated Módulo de bots eliminado. Se conserva la columna para no perder datos; ya no se usa. */
  @Column({ name: 'bot_id', type: 'uuid', nullable: true })
  botId: string | null;

  // AI usage metadata for bot-generated messages
  @Column({ name: 'ai_usage', type: 'jsonb', nullable: true })
  aiUsage: { promptTokens: number; completionTokens: number; model: string; cost: number; credits: number } | null;

  // Botones interactivos enviados con el mensaje (flujos). id = payload enviado al canal.
  @Column({ type: 'jsonb', nullable: true })
  interactive: {
    buttons: { id: string; title: string }[];
    actions?: { type: 'url' | 'call'; title: string; url?: string; phone?: string }[];
    header?: string;
    footer?: string;
  } | null;

  // Credits consumed by this message (unified across all message types)
  @Column({ name: 'credits_cost', type: 'decimal', precision: 10, scale: 4, default: 0 })
  creditsCost: number;

  // Id generado por el cliente al enviar (idempotencia ante reintentos offline).
  @Column({ name: 'client_message_id', type: 'varchar', length: 64, nullable: true })
  clientMessageId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  // Cambia con cada actualización (p. ej. estado de entrega); base del sync incremental.
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
