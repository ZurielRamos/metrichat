/**
 * SQL de la migración 016 (atribución de conversiones). Separado para reutilizarlo en las pruebas.
 * Todo es idempotente.
 *
 * Cadena que queda explícita:
 *   ad_events (toque: anuncio, campaña, conversación)
 *     ← contact_events.ad_event_id (conversión atribuida, con conversación y agente)
 *       ← conversion_logs.contact_event_id (cada envío a una plataforma, incluidos los omitidos)
 */
export const ATTRIBUTION_SCHEMA_SQL: string[] = [
  `ALTER TABLE ad_events
     ADD COLUMN IF NOT EXISTS conversation_id uuid,
     ADD COLUMN IF NOT EXISTS entry_point character varying(20),
     ADD COLUMN IF NOT EXISTS campaign_id character varying(100),
     ADD COLUMN IF NOT EXISTS campaign_name character varying(255),
     ADD COLUMN IF NOT EXISTS adset_id character varying(100),
     ADD COLUMN IF NOT EXISTS adset_name character varying(255),
     ADD COLUMN IF NOT EXISTS ad_id character varying(100),
     ADD COLUMN IF NOT EXISTS ad_name character varying(255)`,
  `ALTER TABLE contact_events
     ADD COLUMN IF NOT EXISTS ad_event_id uuid,
     ADD COLUMN IF NOT EXISTS conversation_id uuid,
     ADD COLUMN IF NOT EXISTS agent_id uuid,
     ADD COLUMN IF NOT EXISTS attribution_model character varying(30),
     ADD COLUMN IF NOT EXISTS attribution_reason character varying(30)`,
  `ALTER TABLE conversion_logs
     ADD COLUMN IF NOT EXISTS contact_event_id uuid,
     ADD COLUMN IF NOT EXISTS event_id character varying(150),
     ADD COLUMN IF NOT EXISTS skip_reason character varying(40),
     ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
     ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
  // Envíos omitidos no tienen toque ni credenciales; los de WhatsApp no usan ad_platforms.
  `ALTER TABLE conversion_logs
     ALTER COLUMN ad_event_id DROP NOT NULL,
     ALTER COLUMN conversion_event_id DROP NOT NULL,
     ALTER COLUMN ad_platform_id DROP NOT NULL`,
];

const UUID = `'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`;

/** Rellenado de toques existentes a partir de lo que ya estaba en `metadata` y `session_id`. */
export const ATTRIBUTION_BACKFILL_SQL: string[] = [
  // Anuncios de WhatsApp: el ctwa_clid se guardaba como fbclid y el titular como utm_campaign.
  `UPDATE ad_events SET
     click_id_type = 'ctwa_clid',
     entry_point = COALESCE(entry_point, 'whatsapp_ad'),
     utm_content = COALESCE(utm_content, metadata->>'headline'),
     utm_campaign = CASE WHEN utm_campaign IN (metadata->>'headline', metadata->>'sourceId') THEN NULL ELSE utm_campaign END,
     ad_id = COALESCE(ad_id, CASE WHEN metadata->>'sourceType' = 'ad' THEN LEFT(metadata->>'sourceId', 100) END)
   WHERE metadata ? 'ctwaClid' AND (click_id_type IS DISTINCT FROM 'ctwa_clid' OR entry_point IS NULL)`,
  `UPDATE ad_events SET entry_point = CASE
       WHEN session_id LIKE 'trk\\_%' THEN 'web'
       WHEN session_id LIKE 'chat\\_%' THEN 'chat_widget'
       WHEN session_id LIKE 'form\\_%' THEN 'form'
       WHEN session_id LIKE 'api\\_%' THEN 'contact_api'
     END
   WHERE entry_point IS NULL AND session_id ~ '^(trk|chat|form|api)_'`,
  // Conversación: la guardada en metadata (WhatsApp) o la del widget (session chat_<id>).
  `UPDATE ad_events ae SET conversation_id = c.id
     FROM conversations c
    WHERE ae.conversation_id IS NULL
      AND c.id = (CASE
        WHEN ae.metadata->>'conversationId' ~* ${UUID} THEN (ae.metadata->>'conversationId')::uuid
        WHEN substring(ae.session_id from 6) ~* ${UUID} AND ae.session_id LIKE 'chat\\_%' THEN substring(ae.session_id from 6)::uuid
      END)`,
  // IDs de campaña, conjunto y anuncio que llegaban por la URL.
  `UPDATE ad_events SET
     campaign_id = COALESCE(campaign_id, LEFT(metadata->>'campaignId', 100)),
     adset_id = COALESCE(adset_id, LEFT(metadata->>'adsetId', 100)),
     ad_id = COALESCE(ad_id, LEFT(metadata->>'adId', 100))
   WHERE (metadata ? 'campaignId' OR metadata ? 'adsetId' OR metadata ? 'adId')
     AND (campaign_id IS NULL OR adset_id IS NULL OR ad_id IS NULL)`,
  `UPDATE ad_events SET campaign_name = LEFT(utm_campaign, 255)
    WHERE campaign_name IS NULL AND utm_campaign IS NOT NULL AND entry_point IS DISTINCT FROM 'whatsapp_ad'`,
];

/**
 * Conversiones existentes: se atribuyen con el mismo modelo que la aplicación (último toque pagado
 * dentro de la ventana de su plataforma; si no hay, el último toque; si no, sin toque) y se ligan a
 * la conversación más reciente del contacto en ese momento.
 */
export const ATTRIBUTION_CONTACT_EVENTS_SQL = `
  UPDATE contact_events ce SET
    ad_event_id = pick.id,
    attribution_model = 'last_paid_touch',
    attribution_reason = CASE WHEN pick.id IS NULL THEN 'no_touch' WHEN pick.paid THEN 'paid_touch' ELSE 'organic_touch' END,
    conversation_id = chosen.id,
    agent_id = COALESCE(ce.agent_id, chosen.assigned_user_id,
                        CASE WHEN ce.source = 'manual' THEN ce.actor_id END)
  FROM contact_events base
  LEFT JOIN LATERAL (
    SELECT ae.id, ae.conversation_id,
           ae.platform IN ('meta','google','tiktok','linkedin','twitter','microsoft') AS paid
      FROM ad_events ae
     WHERE ae.tenant_id = base.tenant_id AND ae.record_id = base.record_id
       AND ae.created_at <= base.created_at AND ae.expires_at > base.created_at
       AND ae.status <> 'orphan'
     ORDER BY (ae.platform IN ('meta','google','tiktok','linkedin','twitter','microsoft')) DESC, ae.created_at DESC
     LIMIT 1
  ) pick ON true
  LEFT JOIN LATERAL (
    SELECT c.id, c.assigned_user_id FROM conversations c
     WHERE c.record_id = base.record_id AND c.created_at <= base.created_at
     ORDER BY c.last_message_at DESC NULLS LAST LIMIT 1
  ) conv ON true
  LEFT JOIN conversations chosen ON chosen.id = COALESCE(base.conversation_id, pick.conversation_id, conv.id)
  WHERE ce.id = base.id AND ce.attribution_model IS NULL
    AND ce.id IN (SELECT id FROM contact_events WHERE attribution_model IS NULL LIMIT $1)`;

export const ATTRIBUTION_INDEXES_SQL: string[] = [
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ad_events_tenant_campaign ON ad_events (tenant_id, platform, campaign_id)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ad_events_tenant_ad ON ad_events (tenant_id, ad_id)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ad_events_conversation ON ad_events (conversation_id)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contact_events_ad_event ON contact_events (ad_event_id)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_contact_events_conversation ON contact_events (conversation_id)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversion_logs_contact_event ON conversion_logs (contact_event_id)`,
  `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS uq_conversion_logs_dispatch
     ON conversion_logs (contact_event_id, conversion_event_id, platform) WHERE contact_event_id IS NOT NULL`,
];
