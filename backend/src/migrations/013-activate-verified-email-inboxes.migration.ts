import { DataSource } from 'typeorm';

/**
 * Los canales de email se activan al verificar su dominio. Activa los que ya tenían
 * el dominio verificado antes de que la verificación cambiara el estado del canal.
 */
export async function activateVerifiedEmailInboxes(dataSource: DataSource): Promise<void> {
  const res = await dataSource.query(
    `UPDATE inboxes SET status = 'connected'
      WHERE channel = 'email_transaccional'
        AND status <> 'connected'
        AND id IN (SELECT inbox_id FROM email_domain_configs WHERE domain_status = 'verified')`,
  );
  console.log(`[Migration] Canales de email activados: ${res?.[1] ?? 0}`);
}
