/**
 * SQL de la migración 015 (asignación por conversación). Igual que la 014, se separa para
 * reutilizarlo en las pruebas de integración. Todo es idempotente. Requiere la 014
 * (`conversations.tenant_id` y sus triggers).
 *
 * Modelo:
 *  - `conversations.assigned_user_id / assigned_team_id / assigned_at`: quién atiende la
 *    conversación ahora y desde cuándo.
 *  - `conversation_assignments`: cada periodo de asignación (desde, hasta, por qué y quién la hizo).
 *    Una conversación tiene a lo sumo un periodo abierto (`ended_at IS NULL`).
 *
 * La asignación sigue a la del contacto, que es lo que usa hoy la aplicación: cuando cambia el
 * agente o equipo de un contacto, cambia el de sus conversaciones abiertas. Las resueltas o
 * archivadas conservan a quien las atendió.
 *
 * Por qué y quién: la aplicación puede indicarlo en la transacción con
 * `withAssignmentContext` (variables `metrichat.assign_reason`, `metrichat.assign_actor_type`
 * y `metrichat.assign_actor_id`). Si no lo indica, el trigger usa el motivo que corresponde y
 * deja vacío al autor.
 */

export const ASSIGNMENT_SCHEMA_SQL: string[] = [
  `ALTER TABLE conversations
     ADD COLUMN IF NOT EXISTS assigned_user_id uuid,
     ADD COLUMN IF NOT EXISTS assigned_team_id uuid,
     ADD COLUMN IF NOT EXISTS assigned_at timestamptz`,
  `CREATE TABLE IF NOT EXISTS conversation_assignments (
     id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
     tenant_id uuid,
     conversation_id uuid NOT NULL,
     user_id uuid,
     team_id uuid,
     reason character varying(30) NOT NULL,
     actor_type character varying(20),
     actor_id uuid,
     started_at timestamptz NOT NULL DEFAULT now(),
     ended_at timestamptz,
     CONSTRAINT "FK_caf43c5a2d0014523418843ec5b" FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
   )`,
];

/** Lee una variable de contexto de la transacción (vacía o inexistente = null). */
const CTX_TEXT_FN = `
CREATE OR REPLACE FUNCTION assignment_ctx(p_name text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting(p_name, true), '')
$$`;

const CTX_UUID_FN = `
CREATE OR REPLACE FUNCTION assignment_ctx_uuid(p_name text) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v::uuid END
  FROM (SELECT current_setting(p_name, true) AS v) s
$$`;

/**
 * Equipo de un agente cuando no se indica uno: el único equipo de la cuenta al que pertenece.
 * Si está en varios o en ninguno no se adivina (null). Se guarda en el momento de la asignación
 * porque la pertenencia a equipos no tiene historial.
 */
const SINGLE_TEAM_FN = `
CREATE OR REPLACE FUNCTION agent_single_team(p_user uuid, p_tenant uuid) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN count(*) = 1 THEN min(t.id::text)::uuid END
  FROM team_members m JOIN teams t ON t.id = m.team_id
  WHERE p_user IS NOT NULL AND m.user_id = p_user AND t.tenant_id = p_tenant
$$`;

/** Conversación nueva de un contacto asignado: hereda su agente y equipo. */
const CONV_BEFORE_INSERT_FN = `
CREATE OR REPLACE FUNCTION conversations_assignment_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_user uuid;
  v_team uuid;
  v_tenant uuid;
BEGIN
  IF NEW.assigned_user_id IS NULL AND NEW.assigned_team_id IS NULL AND NEW.record_id IS NOT NULL THEN
    SELECT assigned_to, assigned_team_id, tenant_id INTO v_user, v_team, v_tenant FROM clients WHERE id = NEW.record_id;
    NEW.assigned_user_id := v_user;
    NEW.assigned_team_id := COALESCE(v_team, agent_single_team(v_user, v_tenant));
  END IF;
  IF NEW.assigned_user_id IS NOT NULL OR NEW.assigned_team_id IS NOT NULL THEN
    NEW.assigned_at := COALESCE(NEW.assigned_at, now());
  END IF;
  RETURN NEW;
END
$$`;

const CONV_AFTER_INSERT_FN = `
CREATE OR REPLACE FUNCTION conversations_assignment_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO conversation_assignments (id, tenant_id, conversation_id, user_id, team_id, reason, actor_type, actor_id, started_at)
  VALUES (gen_random_uuid(), NEW.tenant_id, NEW.id, NEW.assigned_user_id, NEW.assigned_team_id,
          COALESCE(assignment_ctx('metrichat.assign_reason'), 'contact_owner'),
          assignment_ctx('metrichat.assign_actor_type'), assignment_ctx_uuid('metrichat.assign_actor_id'),
          NEW.assigned_at);
  RETURN NULL;
END
$$`;

/**
 * Cambios de una conversación que afectan su asignación. Al reabrirse, o al vincularle un
 * contacto, toma el agente actual del contacto (si tiene). Cada cambio de agente o equipo
 * cierra el periodo abierto y abre uno nuevo.
 */
const CONV_BEFORE_UPDATE_FN = `
CREATE OR REPLACE FUNCTION conversations_assignment_before_update() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_reason text := assignment_ctx('metrichat.assign_reason');
  v_actor_type text := assignment_ctx('metrichat.assign_actor_type');
  v_actor_id uuid := assignment_ctx_uuid('metrichat.assign_actor_id');
  v_user uuid;
  v_team uuid;
BEGIN
  IF NEW.record_id IS NOT NULL AND NEW.status = 'open'
     AND (OLD.status IS DISTINCT FROM 'open' OR NEW.record_id IS DISTINCT FROM OLD.record_id)
     AND NEW.assigned_user_id IS NOT DISTINCT FROM OLD.assigned_user_id
     AND NEW.assigned_team_id IS NOT DISTINCT FROM OLD.assigned_team_id THEN
    SELECT assigned_to, COALESCE(assigned_team_id, agent_single_team(assigned_to, tenant_id))
      INTO v_user, v_team FROM clients WHERE id = NEW.record_id;
    IF v_user IS NOT NULL OR v_team IS NOT NULL THEN
      NEW.assigned_user_id := v_user;
      NEW.assigned_team_id := v_team;
      IF v_reason IS NULL THEN
        v_reason := CASE WHEN NEW.record_id IS DISTINCT FROM OLD.record_id THEN 'contact_linked' ELSE 'reopened' END;
      END IF;
    END IF;
  END IF;

  IF NEW.assigned_user_id IS DISTINCT FROM OLD.assigned_user_id OR NEW.assigned_team_id IS DISTINCT FROM OLD.assigned_team_id THEN
    UPDATE conversation_assignments SET ended_at = now() WHERE conversation_id = NEW.id AND ended_at IS NULL;
    IF NEW.assigned_user_id IS NULL AND NEW.assigned_team_id IS NULL THEN
      NEW.assigned_at := NULL;
    ELSE
      NEW.assigned_at := now();
      INSERT INTO conversation_assignments (id, tenant_id, conversation_id, user_id, team_id, reason, actor_type, actor_id, started_at)
      VALUES (gen_random_uuid(), NEW.tenant_id, NEW.id, NEW.assigned_user_id, NEW.assigned_team_id,
              COALESCE(v_reason, 'manual'), v_actor_type, v_actor_id, NEW.assigned_at);
    END IF;
  END IF;
  RETURN NEW;
END
$$`;

/** Cambio de agente o equipo de un contacto: se aplica a sus conversaciones abiertas. */
const CLIENTS_AFTER_UPDATE_FN = `
CREATE OR REPLACE FUNCTION clients_assignment_after_update() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_team uuid := COALESCE(NEW.assigned_team_id, agent_single_team(NEW.assigned_to, NEW.tenant_id));
  v_prev text := current_setting('metrichat.assign_reason', true);
BEGIN
  IF assignment_ctx('metrichat.assign_reason') IS NULL THEN
    PERFORM set_config('metrichat.assign_reason', 'contact_assignment', true);
  END IF;
  UPDATE conversations SET assigned_user_id = NEW.assigned_to, assigned_team_id = v_team
   WHERE record_id = NEW.id AND status = 'open'
     AND (assigned_user_id IS DISTINCT FROM NEW.assigned_to OR assigned_team_id IS DISTINCT FROM v_team);
  PERFORM set_config('metrichat.assign_reason', COALESCE(v_prev, ''), true);
  RETURN NULL;
END
$$`;

/**
 * Un agente escribe en una conversación sin agente: queda asignada a él (como ya hacía la
 * aplicación con el contacto). Si había solo equipo, se conserva.
 */
const MESSAGES_AFTER_INSERT_FN = `
CREATE OR REPLACE FUNCTION messages_assignment_after_insert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_reason text := current_setting('metrichat.assign_reason', true);
  v_actor_type text := current_setting('metrichat.assign_actor_type', true);
  v_actor_id text := current_setting('metrichat.assign_actor_id', true);
BEGIN
  PERFORM set_config('metrichat.assign_reason', 'auto_reply', true);
  PERFORM set_config('metrichat.assign_actor_type', 'user', true);
  PERFORM set_config('metrichat.assign_actor_id', NEW.sender_id::text, true);
  UPDATE conversations SET
    assigned_user_id = NEW.sender_id,
    assigned_team_id = COALESCE(assigned_team_id, agent_single_team(NEW.sender_id, tenant_id))
  WHERE id = NEW.conversation_id AND assigned_user_id IS NULL;
  PERFORM set_config('metrichat.assign_reason', COALESCE(v_reason, ''), true);
  PERFORM set_config('metrichat.assign_actor_type', COALESCE(v_actor_type, ''), true);
  PERFORM set_config('metrichat.assign_actor_id', COALESCE(v_actor_id, ''), true);
  RETURN NULL;
END
$$`;

export const ASSIGNMENT_FUNCTIONS_SQL: string[] = [
  CTX_TEXT_FN,
  CTX_UUID_FN,
  SINGLE_TEAM_FN,
  CONV_BEFORE_INSERT_FN,
  CONV_AFTER_INSERT_FN,
  CONV_BEFORE_UPDATE_FN,
  CLIENTS_AFTER_UPDATE_FN,
  MESSAGES_AFTER_INSERT_FN,
];

export const ASSIGNMENT_TRIGGERS_SQL: string[] = [
  `DROP TRIGGER IF EXISTS trg_conversations_assign_bi ON conversations`,
  `CREATE TRIGGER trg_conversations_assign_bi BEFORE INSERT ON conversations
     FOR EACH ROW EXECUTE FUNCTION conversations_assignment_before_insert()`,
  `DROP TRIGGER IF EXISTS trg_conversations_assign_ai ON conversations`,
  `CREATE TRIGGER trg_conversations_assign_ai AFTER INSERT ON conversations
     FOR EACH ROW WHEN (NEW.assigned_user_id IS NOT NULL OR NEW.assigned_team_id IS NOT NULL)
     EXECUTE FUNCTION conversations_assignment_after_insert()`,
  `DROP TRIGGER IF EXISTS trg_conversations_assign_bu ON conversations`,
  `CREATE TRIGGER trg_conversations_assign_bu BEFORE UPDATE OF status, record_id, assigned_user_id, assigned_team_id ON conversations
     FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.record_id IS DISTINCT FROM NEW.record_id
                        OR OLD.assigned_user_id IS DISTINCT FROM NEW.assigned_user_id
                        OR OLD.assigned_team_id IS DISTINCT FROM NEW.assigned_team_id)
     EXECUTE FUNCTION conversations_assignment_before_update()`,
  `DROP TRIGGER IF EXISTS trg_clients_assign_au ON clients`,
  `CREATE TRIGGER trg_clients_assign_au AFTER UPDATE OF assigned_to, assigned_team_id ON clients
     FOR EACH ROW WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to OR OLD.assigned_team_id IS DISTINCT FROM NEW.assigned_team_id)
     EXECUTE FUNCTION clients_assignment_after_update()`,
  `DROP TRIGGER IF EXISTS trg_messages_assign_ai ON messages`,
  `CREATE TRIGGER trg_messages_assign_ai AFTER INSERT ON messages
     FOR EACH ROW WHEN (NEW.direction = 'outbound' AND NEW.sender_id IS NOT NULL AND NEW.campaign_id IS NULL
                        AND COALESCE(NEW.source, '') <> 'campaign' AND COALESCE(NEW.message_type, 'text') NOT IN ('note', 'system'))
     EXECUTE FUNCTION messages_assignment_after_insert()`,
];

export const ASSIGNMENT_INDEXES_SQL: string[] = [
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversations_tenant_assignee ON conversations (tenant_id, assigned_user_id)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conversations_tenant_team ON conversations (tenant_id, assigned_team_id)`,
  `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_assign_open ON conversation_assignments (conversation_id) WHERE ended_at IS NULL`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_assign_conversation_started ON conversation_assignments (conversation_id, started_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_assign_tenant_started ON conversation_assignments (tenant_id, started_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_assign_tenant_user_started ON conversation_assignments (tenant_id, user_id, started_at)`,
  `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_conv_assign_tenant_team_started ON conversation_assignments (tenant_id, team_id, started_at)`,
];
