import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
} from 'typeorm';

@Entity('tenants')
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // === IDENTIDAD ===
  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  slug: string;

  @Column({ name: 'icon_path', type: 'varchar', nullable: true })
  iconPath: string;

  // === ESTADO ===
  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'is_dev', type: 'boolean', default: false })
  isDev: boolean;

  @Column({ name: 'max_agents', type: 'int', default: 5 })
  maxAgents: number;

  /**
   * Estado comercial de la cuenta: 'active' (cuenta normal, el valor de todas las existentes),
   * 'trial' (prueba gratis en curso) o 'expired' (prueba vencida: solo lectura hasta contratar).
   */
  @Column({ name: 'plan_status', type: 'varchar', length: 20, default: 'active' })
  planStatus: 'active' | 'trial' | 'expired';

  /** Fin de la prueba gratis. Solo tiene valor mientras `planStatus` es 'trial' o 'expired'. */
  @Column({ name: 'trial_ends_at', type: 'timestamptz', nullable: true })
  trialEndsAt: Date | null;

  // === CONFIGURACIÓN ===
  @Column({ name: 'table_config', type: 'jsonb', nullable: true })
  tableConfig: Record<string, any> | null;

  /**
   * Feature flags por tenant. Default (ausente) = módulo apagado.
   * Permite activar módulos opcionales del CRM sin afectar a tenants existentes.
   */
  @Column({ name: 'features', type: 'jsonb', nullable: true })
  features: {
    /** Módulo Empresas */
    companies?: boolean;
    /** Módulo Proyectos */
    projects?: boolean;
    /** Ciclo de estados de proyecto configurable; si no se define, se usa el default del servicio */
    projectStatuses?: string[];
    /** Módulo Comunicaciones (chat, campañas, canales) */
    comunicaciones?: boolean;
    /** Módulo Automatizaciones (canvas de flujos con integraciones) */
    automatizaciones?: boolean;
    /** Módulo Estudios (cuenta cliente: socios reclutadores, publicar estudios). Apagado por defecto. */
    estudios?: boolean;
  } | null;

  /** Tracking configuration for ad attribution */
  @Column({ name: 'tracking_config', type: 'jsonb', nullable: true })
  trackingConfig: {
    /** Pattern for the tracking code appended to WhatsApp messages. Use {{code}} as placeholder. E.g. "ref-{{code}}", "ticket: {{code}}" */
    codePattern?: string;
    /** Next sequential code number */
    nextCode?: number;
    /** Public token for pixel validation */
    pixelToken?: string;
    /** Last time the pixel sent a ping */
    lastPingAt?: string;
    /** Origin/referer of the last ping */
    lastPingOrigin?: string;
  } | null;

  // === AUDITORÍA ===
  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}
