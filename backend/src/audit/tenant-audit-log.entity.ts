import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

/**
 * Auditoría por tenant (a diferencia de AdminAuditLog, que es de superadmin).
 * Registra acciones sensibles dentro de una cuenta: aprobaciones, cambios de
 * contratos, lectura de datos de pago, etc.
 *
 * NUNCA debe guardarse en `metadata` información sensible (datos de pago,
 * documentos). Solo identificadores y valores no secretos.
 */
@Entity('tenant_audit_logs')
@Index(['tenantId', 'createdAt'])
@Index(['tenantId', 'scopeId', 'createdAt'])
@Index(['tenantId', 'targetType', 'targetId'])
@Index(['tenantId', 'viaPlatform', 'createdAt'])
export class TenantAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  // user | surveyor | system
  @Column({ name: 'actor_type', type: 'varchar', length: 20 })
  actorType: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  /** Etiqueta legible del actor (p. ej. email) para mostrar sin joins. */
  @Column({ name: 'actor_label', type: 'varchar', length: 255, nullable: true })
  actorLabel: string | null;

  /** Rol con el que actuó: rol del tenant (`support`, `admin`...) o de plataforma (`platform_owner`). */
  @Column({ name: 'actor_role', type: 'varchar', length: 30, nullable: true })
  actorRole: string | null;

  /** true si la acción la hizo personal de la plataforma (soporte u owner), no una persona de la cuenta. */
  @Column({ name: 'via_platform', type: 'boolean', default: false })
  viaPlatform: boolean;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;

  /** Identificador de la petición (cabecera x-request-id si llega) para correlacionar con otros registros. */
  @Column({ name: 'request_id', type: 'varchar', length: 64, nullable: true })
  requestId: string | null;

  /** p. ej. reclutamiento.profile.activate */
  @Column({ type: 'varchar', length: 100 })
  action: string;

  @Column({ name: 'target_type', type: 'varchar', length: 50 })
  targetType: string;

  @Column({ name: 'target_id', type: 'uuid', nullable: true })
  targetId: string | null;

  /**
   * Raíz del agregado al que pertenece el hecho (p. ej. el perfil del
   * encuestador cuando se audita uno de sus contratos). Permite listar el
   * historial completo de una entidad con una sola consulta.
   */
  @Column({ name: 'scope_id', type: 'uuid', nullable: true })
  scopeId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
