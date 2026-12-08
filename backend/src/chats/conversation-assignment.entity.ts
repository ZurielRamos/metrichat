import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Conversation } from './conversation.entity';

/**
 * Cada periodo en que una conversación estuvo asignada a un agente o equipo. Lo escribe la base
 * de datos (migración 015): una transferencia cierra el periodo abierto y abre otro.
 *
 * reason: contact_owner (heredada del contacto al crearse) | contact_assignment (cambió la del
 * contacto) | contact_linked | reopened | auto_reply (respondió un agente) | flow | backfill | manual.
 */
@Entity('conversation_assignments')
@Index('idx_conv_assign_open', ['conversationId'], {
  unique: true,
  where: '"ended_at" IS NULL',
})
@Index('idx_conv_assign_conversation_started', ['conversationId', 'startedAt'])
@Index('idx_conv_assign_tenant_started', ['tenantId', 'startedAt'])
@Index('idx_conv_assign_tenant_user_started', [
  'tenantId',
  'userId',
  'startedAt',
])
@Index('idx_conv_assign_tenant_team_started', [
  'tenantId',
  'teamId',
  'startedAt',
])
export class ConversationAssignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId: string | null;

  @Column({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation: Conversation;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ name: 'team_id', type: 'uuid', nullable: true })
  teamId: string | null;

  @Column({ type: 'varchar', length: 30 })
  reason: string;

  /** user | flow | system. Null = no indicado. */
  @Column({ name: 'actor_type', type: 'varchar', length: 20, nullable: true })
  actorType: string | null;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt: Date;

  /** Null mientras sea la asignación vigente. */
  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt: Date | null;
}
