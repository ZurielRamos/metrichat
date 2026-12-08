import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Conversation } from './conversation.entity';

/**
 * Historial de una conversación: cuándo se abrió, y cada cambio de estado (abierta, resuelta,
 * archivada) o de automatización (bot activo, pausado, transferido a una persona).
 *
 * Lo escribe la base de datos (triggers de la migración 014), así que cubre cualquier camino
 * que cambie la conversación. Quién hizo el cambio (`actorType`) lo completa la aplicación
 * justo después, cuando lo sabe (ver `ConversationTimingService.attributeLastChange`); si
 * queda vacío, el cambio fue automático o no se pudo atribuir.
 */
@Entity('conversation_events')
@Index('idx_conv_events_tenant_created', ['tenantId', 'createdAt'])
@Index('idx_conv_events_conversation_created', ['conversationId', 'createdAt'])
@Index('idx_conv_events_tenant_type_created', ['tenantId', 'type', 'createdAt'])
export class ConversationEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId: string | null;

  @Column({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;

  @Column({ name: 'inbox_id', type: 'uuid', nullable: true })
  inboxId: string | null;

  /** opened | status_changed | bot_status_changed */
  @Column({ type: 'varchar', length: 30 })
  type: string;

  @Column({ name: 'from_value', type: 'varchar', length: 40, nullable: true })
  fromValue: string | null;

  @Column({ name: 'to_value', type: 'varchar', length: 40, nullable: true })
  toValue: string | null;

  /** user | flow | bot | system. Null = no atribuido. */
  @Column({ name: 'actor_type', type: 'varchar', length: 20, nullable: true })
  actorType: string | null;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
