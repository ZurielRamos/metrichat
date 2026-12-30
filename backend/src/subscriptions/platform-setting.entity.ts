import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Configuración general de la plataforma (clave → valor JSON). */
@Entity('platform_settings')
export class PlatformSetting {
  @PrimaryColumn({ type: 'varchar', length: 80 })
  key: string;

  @Column({ type: 'jsonb' })
  value: unknown;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
