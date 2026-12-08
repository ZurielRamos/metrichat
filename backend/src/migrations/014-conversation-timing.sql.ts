/**
 * SQL de la migración 014 (tiempos de atención). Se separa de la migración para poder
 * reutilizarlo en las pruebas de integración, donde TypeORM crea las tablas a partir de
 * las entidades y solo faltan las funciones y los triggers.
 *
 * Todo es idempotente: se puede ejecutar varias veces y en cualquier orden respecto a
 * `synchronize` de TypeORM.
 */

/** Columnas y tabla nuevas. Los tipos coinciden con las entidades para que `synchronize` no las toque. */
export const TIMING_SCHEMA_SQL: string[] = [
  `ALTER TABLE conversations
     ADD COLUMN IF NOT EXISTS tenant_id uuid,
     ADD COLUMN IF NOT EXISTS first_inbound_at timestamptz,
     ADD COLUMN IF NOT EXISTS last_inbound_at timestamptz,
     ADD COLUMN IF NOT EXISTS last_response_at timestamptz,
     ADD COLUMN IF NOT EXISTS awaiting_reply_since timestamptz,
     ADD COLUMN IF NOT EXISTS first_response_at timestamptz,
     ADD COLUMN IF NOT EXISTS first_response_kind character varying(20),
     ADD COLUMN IF NOT EXISTS first_response_user_id uuid,
     ADD COLUMN IF NOT EXISTS first_human_response_at timestamptz,
     ADD COLUMN IF NOT EXISTS first_human_response_user_id uuid,
     ADD COLUMN IF NOT EXISTS resolved_at timestamptz,
     ADD COLUMN IF NOT EXISTS stats_dirty boolean NOT NULL DEFAULT false`,
  `ALTER TABLE messages
     ADD COLUMN IF NOT EXISTS tenant_id uuid,
     ADD COLUMN IF NOT EXISTS reply_latency_ms integer,
     ADD COLUMN IF NOT EXISTS responder_kind character varying(20)`,
  `CREATE TABLE IF NOT EXISTS conversation_events (
     id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
     tenant_id uuid,
     conversation_id uuid NOT NULL,
     inbox_id uuid,
     type character varying(30) NOT NULL,
     from_value character varying(40),
     to_value character varying(40),
     actor_type character varying(20),
     actor_id uuid,
     metadata jsonb,
     created_at timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT "FK_ba970f7c2f1f3d96bcfbda1a998" FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
   )`,
];

/** Quién envió un mensaje saliente. Una sola definición para el trigger y el recálculo. */
const RESPONDER_KIND_FN = `
CREATE OR REPLACE FUNCTION message_responder_kind(p_sender uuid, p_source text, p_bot uuid, p_flow uuid)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_sender IS NOT NULL THEN 'agent'
    WHEN p_source = 'app' THEN 'app'
    WHEN p_bot IS NOT NULL THEN 'bot'
    WHEN p_flow IS NOT NULL THEN 'flow'
    ELSE 'automation'
  END
$$`;

/**
 * Antes de insertar un mensaje: le pone la cuenta y, si es una respuesta, cuánto tardó y quién
 * la envió; y actualiza la conversación (quién espera respuesta, primera respuesta, etc.).
 *
 * - Notas internas, mensajes de sistema y difusiones de campañas no son parte de la conversación
 *   con el contacto: solo reciben la cuenta, y no bloquean la conversación (las campañas insertan
 *   muchos mensajes de golpe y bloquear filas en distinto orden causaría interbloqueos).
 * - Si el mensaje es más antiguo que la última actividad (historial importado, o dos mensajes casi
 *   simultáneos), no se puede seguir el estado de forma incremental: la conversación queda marcada
 *   `stats_dirty` y se recalcula completa con `conversation_recompute_stats`.
 */
const MESSAGES_BEFORE_INSERT_FN = `
CREATE OR REPLACE FUNCTION messages_timing_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  c conversations%ROWTYPE;
  v_kind text;
  v_latest timestamptz;
  v_answers boolean;
BEGIN
  SELECT tenant_id INTO NEW.tenant_id FROM conversations WHERE id = NEW.conversation_id;

  IF COALESCE(NEW.message_type, 'text') IN ('note', 'system') THEN
    RETURN NEW;
  END IF;
  IF NEW.direction = 'outbound' AND (NEW.campaign_id IS NOT NULL OR COALESCE(NEW.source, '') = 'campaign') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO c FROM conversations WHERE id = NEW.conversation_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.direction = 'outbound' THEN
    NEW.responder_kind := message_responder_kind(NEW.sender_id, NEW.source, NEW.bot_id, NEW.reply_flow_id);
  END IF;

  v_latest := GREATEST(c.last_inbound_at, c.last_response_at);
  IF v_latest IS NOT NULL AND NEW.created_at < v_latest THEN
    UPDATE conversations SET stats_dirty = true WHERE id = c.id AND NOT stats_dirty;
    RETURN NEW;
  END IF;

  IF NEW.direction = 'inbound' THEN
    UPDATE conversations SET
      first_inbound_at = COALESCE(first_inbound_at, NEW.created_at),
      last_inbound_at = NEW.created_at,
      awaiting_reply_since = COALESCE(awaiting_reply_since, NEW.created_at)
    WHERE id = c.id;
    RETURN NEW;
  END IF;

  -- Saliente: solo es una «respuesta» si el contacto estaba esperando.
  v_answers := c.awaiting_reply_since IS NOT NULL;
  IF v_answers THEN
    NEW.reply_latency_ms := LEAST(
      GREATEST(0, (EXTRACT(EPOCH FROM (NEW.created_at - c.awaiting_reply_since)) * 1000)::bigint),
      2147483647
    )::integer;
  END IF;
  v_kind := NEW.responder_kind;

  UPDATE conversations SET
    last_response_at = NEW.created_at,
    awaiting_reply_since = NULL,
    first_response_at = CASE WHEN v_answers AND first_response_at IS NULL THEN NEW.created_at ELSE first_response_at END,
    first_response_kind = CASE WHEN v_answers AND first_response_at IS NULL THEN v_kind ELSE first_response_kind END,
    first_response_user_id = CASE WHEN v_answers AND first_response_at IS NULL THEN NEW.sender_id ELSE first_response_user_id END,
    first_human_response_at = CASE
      WHEN first_human_response_at IS NULL AND v_kind IN ('agent', 'app') AND first_inbound_at IS NOT NULL
      THEN NEW.created_at ELSE first_human_response_at END,
    first_human_response_user_id = CASE
      WHEN first_human_response_at IS NULL AND v_kind IN ('agent', 'app') AND first_inbound_at IS NOT NULL
      THEN NEW.sender_id ELSE first_human_response_user_id END
  WHERE id = c.id;
  RETURN NEW;
END
$$`;

/**
 * Recalcula desde cero los tiempos de una conversación leyendo sus mensajes en orden. Es la
 * definición de referencia: el trigger incremental debe dar lo mismo cuando los mensajes entran
 * en orden. Sirve para el rellenado inicial, para el historial importado y para reparar.
 */
const RECOMPUTE_FN = `
CREATE OR REPLACE FUNCTION conversation_recompute_stats(p_conversation_id uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  m record;
  v_first_inbound timestamptz;
  v_last_inbound timestamptz;
  v_last_response timestamptz;
  v_awaiting timestamptz;
  v_fr_at timestamptz;
  v_fr_kind text;
  v_fr_user uuid;
  v_fh_at timestamptz;
  v_fh_user uuid;
  v_kind text;
  v_latency integer;
BEGIN
  PERFORM 1 FROM conversations WHERE id = p_conversation_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  FOR m IN
    SELECT id, direction, created_at, sender_id, source, bot_id, reply_flow_id, responder_kind, reply_latency_ms
    FROM messages
    WHERE conversation_id = p_conversation_id
      AND COALESCE(message_type, 'text') NOT IN ('note', 'system')
      AND NOT (direction = 'outbound' AND (campaign_id IS NOT NULL OR COALESCE(source, '') = 'campaign'))
    ORDER BY created_at, id
  LOOP
    IF m.direction = 'inbound' THEN
      v_first_inbound := COALESCE(v_first_inbound, m.created_at);
      v_last_inbound := m.created_at;
      v_awaiting := COALESCE(v_awaiting, m.created_at);
    ELSE
      v_kind := message_responder_kind(m.sender_id, m.source, m.bot_id, m.reply_flow_id);
      v_latency := NULL;
      IF v_awaiting IS NOT NULL THEN
        v_latency := LEAST(
          GREATEST(0, (EXTRACT(EPOCH FROM (m.created_at - v_awaiting)) * 1000)::bigint),
          2147483647
        )::integer;
        IF v_fr_at IS NULL THEN
          v_fr_at := m.created_at;
          v_fr_kind := v_kind;
          v_fr_user := m.sender_id;
        END IF;
      END IF;
      IF v_fh_at IS NULL AND v_kind IN ('agent', 'app') AND v_first_inbound IS NOT NULL THEN
        v_fh_at := m.created_at;
        v_fh_user := m.sender_id;
      END IF;
      v_last_response := m.created_at;
      v_awaiting := NULL;
      IF m.responder_kind IS DISTINCT FROM v_kind OR m.reply_latency_ms IS DISTINCT FROM v_latency THEN
        UPDATE messages SET responder_kind = v_kind, reply_latency_ms = v_latency WHERE id = m.id;
      END IF;
    END IF;
  END LOOP;

  UPDATE conversations SET
    first_inbound_at = v_first_inbound,
    last_inbound_at = v_last_inbound,
    last_response_at = v_last_response,
    awaiting_reply_since = v_awaiting,
    first_response_at = v_fr_at,
    first_response_kind = v_fr_kind,
    first_response_user_id = v_fr_user,
    first_human_response_at = v_fh_at,
    first_human_response_user_id = v_fh_user,
    stats_dirty = false
  WHERE id = p_conversation_id;
END
$$`;

const CONVERSATIONS_BEFORE_INSERT_FN = `
CREATE OR REPLACE FUNCTION conversations_timing_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tenant_id IS NULL THEN
    SELECT tenant_id INTO NEW.tenant_id FROM inboxes WHERE id = NEW.inbox_id;
  END IF;
  RETURN NEW;
END
$$`;

const CONVERSATIONS_AFTER_INSERT_FN = `
CREATE OR REPLACE FUNCTION conversations_timing_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO conversation_events (id, tenant_id, conversation_id, inbox_id, type, to_value, created_at)
  VALUES (gen_random_uuid(), NEW.tenant_id, NEW.id, NEW.inbox_id, 'opened', NEW.status, NEW.created_at);
  RETURN NULL;
END
$$`;

/** Al resolver se guarda la fecha; al reabrir se borra. */
const CONVERSATIONS_BEFORE_UPDATE_FN = `
CREATE OR REPLACE FUNCTION conversations_timing_before_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('resolved', 'closed') AND OLD.status NOT IN ('resolved', 'closed') THEN
    NEW.resolved_at := now();
  ELSIF NEW.status = 'open' THEN
    NEW.resolved_at := NULL;
  END IF;
  RETURN NEW;
END
$$`;

const CONVERSATIONS_AFTER_UPDATE_FN = `
CREATE OR REPLACE FUNCTION conversations_timing_after_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO conversation_events (id, tenant_id, conversation_id, inbox_id, type, from_value, to_value, created_at)
    VALUES (gen_random_uuid(), NEW.tenant_id, NEW.id, NEW.inbox_id, 'status_changed', OLD.status, NEW.status, now());
  END IF;
  IF NEW.bot_status IS DISTINCT FROM OLD.bot_status THEN
    INSERT INTO conversation_events (id, tenant_id, conversation_id, inbox_id, type, from_value, to_value, created_at)
    VALUES (gen_random_uuid(), NEW.tenant_id, NEW.id, NEW.inbox_id, 'bot_status_changed', OLD.bot_status, NEW.bot_status, now());
  END IF;
  RETURN NULL;
END
$$`;

export const TIMING_FUNCTIONS_SQL: string[] = [
  RESPONDER_KIND_FN,
  MESSAGES_BEFORE_INSERT_FN,
  RECOMPUTE_FN,
  CONVERSATIONS_BEFORE_INSERT_FN,
  CONVERSATIONS_AFTER_INSERT_FN,
  CONVERSATIONS_BEFORE_UPDATE_FN,
  CONVERSATIONS_AFTER_UPDATE_FN,
];

export const TIMING_TRIGGERS_SQL: string[] = [
  `DROP TRIGGER IF EXISTS trg_messages_timing ON messages`,
  `CREATE TRIGGER trg_messages_timing BEFORE INSERT ON messages
     FOR EACH ROW EXECUTE FUNCTION messages_timing_before_insert()`,
  `DROP TRIGGER IF EXISTS trg_conversations_timing_bi ON conversations`,
  `CREATE TRIGGER trg_conversations_timing_bi BEFORE INSERT ON conversations
     FOR EACH ROW EXECUTE FUNCTION conversations_timing_before_insert()`,
  `DROP TRIGGER IF EXISTS trg_conversations_timing_ai ON conversations`,
  `CREATE TRIGGER trg_conversations_timing_ai AFTER INSERT ON conversations
     FOR EACH ROW EXECUTE FUNCTION conversations_timing_after_insert()`,
  `DROP TRIGGER IF EXISTS trg_conversations_timing_bu ON conversations`,
  `CREATE TRIGGER trg_conversations_timing_bu BEFORE UPDATE OF status ON conversations
     FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
     EXECUTE FUNCTION conversations_timing_before_update()`,
  `DROP TRIGGER IF EXISTS trg_conversations_timing_au ON conversations`,
  `CREATE TRIGGER trg_conversations_timing_au AFTER UPDATE OF status, bot_status ON conversations
     FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.bot_status IS DISTINCT FROM NEW.bot_status)
     EXECUTE FUNCTION conversations_timing_after_update()`,
];

/**
 * Índices con el mismo nombre que declaran las entidades. En producción se crean aparte y con
 * CONCURRENTLY (no bloquea las escrituras); así `synchronize` los encuentra y no intenta crearlos.
 */
export const TIMING_INDEXES_SQL: string[] = [
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_messages_tenant_created ON messages (tenant_id, created_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_messages_tenant_sender_created ON messages (tenant_id, sender_id, created_at) WHERE sender_id IS NOT NULL`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversations_tenant_status ON conversations (tenant_id, status)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversations_tenant_created ON conversations (tenant_id, created_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversations_stats_dirty ON conversations (id) WHERE stats_dirty = true`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_events_tenant_created ON conversation_events (tenant_id, created_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_events_conversation_created ON conversation_events (conversation_id, created_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_events_tenant_type_created ON conversation_events (tenant_id, type, created_at)`,
];
