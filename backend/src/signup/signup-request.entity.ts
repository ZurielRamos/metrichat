import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Un intento de registro. Mientras el correo no se verifica NO existe ningún usuario ni cuenta:
 * solo esta fila, con el hash de la contraseña y el hash (HMAC) del código de 6 dígitos.
 * También sirve de registro para limitar abusos por correo y por red.
 *
 * method: 'email' (con código) | 'google' (verificado por Google, se consume al instante)
 *         | 'existing' (el correo ya tenía cuenta: solo se avisó al dueño, sin código)
 */
@Entity('signup_requests')
@Index(['email', 'createdAt'])
@Index(['ip', 'createdAt'])
export class SignupRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 100, nullable: true })
  passwordHash: string | null;

  @Column({ name: 'code_hash', type: 'varchar', length: 64, nullable: true })
  codeHash: string | null;

  @Column({ type: 'integer', default: 0 })
  attempts: number;

  /** Cuántos correos con código se enviaron para esta solicitud (tope para evitar spam). */
  @Column({ name: 'send_count', type: 'integer', default: 0 })
  sendCount: number;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'last_sent_at', type: 'timestamptz', nullable: true })
  lastSentAt: Date | null;

  /** Verificada, reemplazada por otra o resuelta. Una solicitud consumida no sirve para nada. */
  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @Column({ type: 'varchar', length: 12, default: 'email' })
  method: 'email' | 'google' | 'existing';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
