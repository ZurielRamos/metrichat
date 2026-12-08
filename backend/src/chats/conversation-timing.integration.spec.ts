/**
 * Tiempos de atención de las conversaciones (migración 014) sobre un PostgreSQL real: el trigger
 * incremental, el recálculo de referencia, el historial de estados, la migración sobre datos
 * existentes y que las entidades no pisen lo que mantiene la base de datos.
 * Se omite sin base de pruebas (ver testing/test-db.ts).
 */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { User } from '../users/user.entity';
import { Inbox } from './inbox.entity';
import { Conversation } from './conversation.entity';
import { Message } from './message.entity';
import { ConversationEvent } from './conversation-event.entity';
import { ConversationTimingService } from './conversation-timing.service';
import { TIMING_FUNCTIONS_SQL, TIMING_SCHEMA_SQL, TIMING_TRIGGERS_SQL } from '../migrations/014-conversation-timing.sql';
import { addConversationTiming } from '../migrations/014-conversation-timing.migration';
import { addConversationAssignment } from '../migrations/015-conversation-assignment.migration';

const T0 = Date.UTC(2026, 0, 5, 12, 0, 0);
/** Instante `s` segundos después de T0. */
const at = (s: number) => new Date(T0 + s * 1000);

(testDbEnabled ? describe : describe.skip)('Tiempos de atención (PostgreSQL)', () => {
  let db: TestDb;
  let ds: DataSource;
  let tenantId: string;
  let otherTenantId: string;
  let inboxId: string;
  let agentA: string;
  let agentB: string;
  let seq = 0;

  const conversations = () => ds.getRepository(Conversation);
  const messages = () => ds.getRepository(Message);

  const newConversation = async (inbox = inboxId, status = 'open') =>
    conversations().save(conversations().create({ inboxId: inbox, contactId: `c${++seq}`, status }));

  const send = (conversationId: string, direction: 'inbound' | 'outbound', s: number, extra: Partial<Message> = {}) =>
    messages().save(messages().create({ conversationId, direction, messageType: 'text', content: `m${s}`, createdAt: at(s), ...extra }));

  /** Estado de la conversación tal como está en la base de datos (sin pasar por la entidad). */
  const stats = async (id: string) => {
    const [r] = await ds.query(
      `SELECT tenant_id, first_inbound_at, last_inbound_at, last_response_at, awaiting_reply_since, first_response_at,
              first_response_kind, first_response_user_id, first_human_response_at, first_human_response_user_id,
              resolved_at, stats_dirty FROM conversations WHERE id = $1`,
      [id],
    );
    return r;
  };
  const msg = async (id: string) => (await ds.query(`SELECT tenant_id, reply_latency_ms, responder_kind FROM messages WHERE id = $1`, [id]))[0];
  const secs = (d: Date | null) => (d ? (d.getTime() - T0) / 1000 : null);

  beforeAll(async () => {
    db = await openTestDb();
    ds = db.ds;
    // `synchronize` ya creó tablas, columnas e índices desde las entidades; faltan funciones y triggers.
    // Los índices de la migración no se crean aquí: CREATE INDEX CONCURRENTLY espera a que terminen las
    // transacciones abiertas, también las de otras suites que esperan el bloqueo de la base de pruebas.
    for (const sql of [...TIMING_SCHEMA_SQL, ...TIMING_FUNCTIONS_SQL, ...TIMING_TRIGGERS_SQL]) await ds.query(sql);

    const mk = <T>(entity: any, data: Record<string, unknown>) => ds.getRepository(entity).save(ds.getRepository(entity).create(data)) as Promise<T>;
    tenantId = (await mk<Tenant>(Tenant, { name: 'Cuenta A', slug: 'cuenta-a', isActive: true })).id;
    otherTenantId = (await mk<Tenant>(Tenant, { name: 'Cuenta B', slug: 'cuenta-b', isActive: true })).id;
    inboxId = (await mk<Inbox>(Inbox, { tenantId, name: 'WhatsApp', channel: 'whatsapp' })).id;
    agentA = (await mk<User>(User, { name: 'Ana', email: 'ana@test.dev', password: 'x' })).id;
    agentB = (await mk<User>(User, { name: 'Beto', email: 'beto@test.dev', password: 'x' })).id;
  });

  afterAll(async () => {
    await db?.close();
  });

  describe('trigger de mensajes', () => {
    it('copia la cuenta a la conversación y a sus mensajes', async () => {
      const conv = await newConversation();
      const m = await send(conv.id, 'inbound', 0);
      expect((await stats(conv.id)).tenant_id).toBe(tenantId);
      expect((await msg(m.id)).tenant_id).toBe(tenantId);
    });

    it('un mensaje del contacto deja a la conversación esperando respuesta desde el primero sin contestar', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 10);
      await send(conv.id, 'inbound', 40);
      const s = await stats(conv.id);
      expect(secs(s.first_inbound_at)).toBe(10);
      expect(secs(s.last_inbound_at)).toBe(40);
      expect(secs(s.awaiting_reply_since)).toBe(10);
      expect(s.first_response_at).toBeNull();
    });

    it('la respuesta de un agente mide cuánto tardó, cierra la espera y fija la primera respuesta', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      const reply = await send(conv.id, 'outbound', 90, { senderId: agentA });
      expect(await msg(reply.id)).toMatchObject({ reply_latency_ms: 90_000, responder_kind: 'agent' });
      const s = await stats(conv.id);
      expect(s.awaiting_reply_since).toBeNull();
      expect(secs(s.first_response_at)).toBe(90);
      expect(s.first_response_kind).toBe('agent');
      expect(s.first_response_user_id).toBe(agentA);
      expect(secs(s.first_human_response_at)).toBe(90);
      expect(s.first_human_response_user_id).toBe(agentA);
    });

    it('un segundo mensaje del agente sin que el contacto espere no es una respuesta', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      await send(conv.id, 'outbound', 30, { senderId: agentA });
      const followUp = await send(conv.id, 'outbound', 60, { senderId: agentA });
      expect((await msg(followUp.id)).reply_latency_ms).toBeNull();
      expect(secs((await stats(conv.id)).first_response_at)).toBe(30);
    });

    it('cada vuelta del contacto vuelve a medirse desde su último mensaje sin contestar', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      await send(conv.id, 'outbound', 10, { senderId: agentA });
      await send(conv.id, 'inbound', 100);
      await send(conv.id, 'inbound', 130);
      const second = await send(conv.id, 'outbound', 160, { senderId: agentB });
      expect((await msg(second.id)).reply_latency_ms).toBe(60_000);
    });

    it('distingue bot, flujo y respuesta desde la app del celular; la primera de una persona se guarda aparte', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      const bot = await send(conv.id, 'outbound', 2, { botId: '11111111-1111-4111-8111-111111111111' });
      expect((await msg(bot.id)).responder_kind).toBe('bot');
      let s = await stats(conv.id);
      expect(s.first_response_kind).toBe('bot');
      expect(s.first_human_response_at).toBeNull();

      await send(conv.id, 'inbound', 20);
      const human = await send(conv.id, 'outbound', 50, { source: 'app' });
      expect((await msg(human.id)).responder_kind).toBe('app');
      s = await stats(conv.id);
      expect(s.first_response_kind).toBe('bot'); // la primera sigue siendo la del bot
      expect(secs(s.first_human_response_at)).toBe(50);
      expect(s.first_human_response_user_id).toBeNull();

      const flowConv = await newConversation();
      await send(flowConv.id, 'inbound', 0);
      const flow = await send(flowConv.id, 'outbound', 1, { replyFlowId: '22222222-2222-4222-8222-222222222222' });
      expect((await msg(flow.id)).responder_kind).toBe('flow');
      const auto = await send(flowConv.id, 'outbound', 5);
      expect((await msg(auto.id)).responder_kind).toBe('automation');
    });

    it('ignora notas internas, mensajes de sistema y difusiones de campañas', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      await send(conv.id, 'outbound', 5, { messageType: 'note', senderId: agentA });
      await send(conv.id, 'outbound', 6, { messageType: 'system' });
      const campaign = await send(conv.id, 'outbound', 7, { source: 'campaign' });
      const s = await stats(conv.id);
      expect(secs(s.awaiting_reply_since)).toBe(0);
      expect(s.first_response_at).toBeNull();
      expect(await msg(campaign.id)).toMatchObject({ reply_latency_ms: null, responder_kind: null });
      // Siguen llevando la cuenta.
      expect((await msg(campaign.id)).tenant_id).toBe(tenantId);
    });

    it('un mensaje que llega fuera de orden marca la conversación y el recálculo la repara', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 100);
      const early = await send(conv.id, 'inbound', 10); // historial importado: anterior a lo que ya hay
      expect((await stats(conv.id)).stats_dirty).toBe(true);
      expect((await msg(early.id)).tenant_id).toBe(tenantId);

      await new ConversationTimingService(ds, { get: () => 'false' } as any).recompute(conv.id);
      const s = await stats(conv.id);
      expect(s.stats_dirty).toBe(false);
      expect(secs(s.first_inbound_at)).toBe(10);
      expect(secs(s.last_inbound_at)).toBe(100);
      expect(secs(s.awaiting_reply_since)).toBe(10);
    });

    it('recomputeDirty repara solo las marcadas', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 50);
      await send(conv.id, 'inbound', 5);
      const svc = new ConversationTimingService(ds, { get: () => 'false' } as any);
      expect(await svc.recomputeDirty()).toBeGreaterThanOrEqual(1);
      expect(await svc.recomputeDirty()).toBe(0);
    });

    it('el trigger incremental da lo mismo que el recálculo para secuencias aleatorias', async () => {
      // Generador determinista para que un fallo sea reproducible.
      let state = 12345;
      const rand = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
      const kinds: Array<Partial<Message>> = [{ senderId: agentA }, { senderId: agentB }, { source: 'app' }, { botId: '11111111-1111-4111-8111-111111111111' }, { replyFlowId: '22222222-2222-4222-8222-222222222222' }, {}];
      for (let run = 0; run < 40; run++) {
        const conv = await newConversation();
        let t = 1000 * run;
        const ids: string[] = [];
        for (let i = 0; i < 4 + Math.floor(rand() * 10); i++) {
          t += 1 + Math.floor(rand() * 600);
          const r = rand();
          const m =
            r < 0.45
              ? await send(conv.id, 'inbound', t)
              : r < 0.55
                ? await send(conv.id, 'outbound', t, { messageType: 'note', senderId: agentA })
                : r < 0.62
                  ? await send(conv.id, 'outbound', t, { source: 'campaign' })
                  : await send(conv.id, 'outbound', t, kinds[Math.floor(rand() * kinds.length)]);
          ids.push(m.id);
        }
        const before = { conv: await stats(conv.id), msgs: await Promise.all(ids.map(msg)) };
        await ds.query('SELECT conversation_recompute_stats($1)', [conv.id]);
        const after = { conv: await stats(conv.id), msgs: await Promise.all(ids.map(msg)) };
        expect(after).toEqual(before);
      }
    });
  });

  describe('estados e historial', () => {
    const events = (id: string) =>
      ds.query(`SELECT type, from_value, to_value, actor_type, actor_id, tenant_id FROM conversation_events WHERE conversation_id = $1 ORDER BY created_at, type`, [id]);

    it('registra la apertura con la cuenta', async () => {
      const conv = await newConversation();
      expect(await events(conv.id)).toEqual([{ type: 'opened', from_value: null, to_value: 'open', actor_type: null, actor_id: null, tenant_id: tenantId }]);
    });

    it('guarda la fecha al resolver, la borra al reabrir y deja constancia de cada cambio', async () => {
      const conv = await newConversation();
      await conversations().update(conv.id, { status: 'resolved' });
      expect((await stats(conv.id)).resolved_at).not.toBeNull();
      await conversations().update(conv.id, { status: 'open' });
      expect((await stats(conv.id)).resolved_at).toBeNull();
      const changes = (await events(conv.id)).filter((e: any) => e.type === 'status_changed');
      expect(changes.map((e: any) => `${e.from_value}>${e.to_value}`)).toEqual(['open>resolved', 'resolved>open']);
    });

    it('un guardado normal desde la entidad también deja constancia y fija la fecha', async () => {
      const conv = await newConversation();
      const loaded = await conversations().findOneByOrFail({ id: conv.id });
      loaded.status = 'resolved';
      await conversations().save(loaded);
      expect((await stats(conv.id)).resolved_at).not.toBeNull();
    });

    it('registra los cambios de automatización y atribuye el último a quien lo hizo', async () => {
      const conv = await newConversation();
      await conversations().update(conv.id, { botStatus: 'handed_off' });
      const svc = new ConversationTimingService(ds, { get: () => 'false' } as any);
      await svc.attributeLastChange(conv.id, 'bot_status_changed', { type: 'user', id: agentA });
      const [e] = (await events(conv.id)).filter((x: any) => x.type === 'bot_status_changed');
      expect(e).toMatchObject({ from_value: 'active', to_value: 'handed_off', actor_type: 'user', actor_id: agentA });
    });

    it('la atribución solo toca el último cambio sin autor', async () => {
      const conv = await newConversation();
      const svc = new ConversationTimingService(ds, { get: () => 'false' } as any);
      await conversations().update(conv.id, { status: 'resolved' });
      await svc.attributeLastChange(conv.id, 'status_changed', { type: 'user', id: agentA });
      await conversations().update(conv.id, { status: 'open' }); // reapertura automática, sin autor
      await svc.attributeLastChange(conv.id, 'status_changed', { type: 'flow' });
      const changes = (await events(conv.id)).filter((e: any) => e.type === 'status_changed');
      expect(changes.map((e: any) => e.actor_type)).toEqual(['user', 'flow']);
    });

    it('al borrar la conversación se borra su historial', async () => {
      const conv = await newConversation();
      await conversations().delete(conv.id);
      expect(await events(conv.id)).toEqual([]);
    });
  });

  describe('la aplicación no pisa lo que mantiene la base de datos', () => {
    it('guardar una conversación cargada antes del mensaje no borra los tiempos', async () => {
      const conv = await newConversation();
      const stale = await conversations().findOneByOrFail({ id: conv.id }); // se carga antes del mensaje
      await send(conv.id, 'inbound', 0);
      await send(conv.id, 'outbound', 20, { senderId: agentA });
      stale.lastMessage = 'hola';
      await conversations().save(stale);
      const s = await stats(conv.id);
      expect(secs(s.first_response_at)).toBe(20);
      expect(secs(s.first_inbound_at)).toBe(0);
      expect(s.tenant_id).toBe(tenantId);
    });

    it('guardar de nuevo un mensaje no borra su latencia', async () => {
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      const reply = await send(conv.id, 'outbound', 45, { senderId: agentA });
      reply.status = 'delivered';
      await messages().save(reply);
      expect(await msg(reply.id)).toMatchObject({ reply_latency_ms: 45_000, responder_kind: 'agent', tenant_id: tenantId });
    });
  });

  describe('cuentas', () => {
    it('cada mensaje y conversación lleva la cuenta de su canal', async () => {
      const otherInbox = (await ds.getRepository(Inbox).save(ds.getRepository(Inbox).create({ tenantId: otherTenantId, name: 'SMS', channel: 'sms' }))).id;
      const conv = await newConversation(otherInbox);
      const m = await send(conv.id, 'inbound', 0);
      expect((await stats(conv.id)).tenant_id).toBe(otherTenantId);
      expect((await msg(m.id)).tenant_id).toBe(otherTenantId);
    });
  });

  describe('migración sobre datos existentes', () => {
    it('rellena cuenta, tiempos y apertura de lo anterior y deja el esquema igual que las entidades', async () => {
      // Estado «antes de la migración»: conversaciones con mensajes y ninguna de las columnas nuevas.
      const conv = await newConversation();
      await send(conv.id, 'inbound', 0);
      const reply = await send(conv.id, 'outbound', 75, { senderId: agentA });
      const other = await newConversation();
      await send(other.id, 'inbound', 5);
      const expected = { conv: await stats(conv.id), reply: await msg(reply.id), other: await stats(other.id) };

      for (const t of ['trg_messages_timing ON messages', 'trg_conversations_timing_bi ON conversations', 'trg_conversations_timing_ai ON conversations', 'trg_conversations_timing_bu ON conversations', 'trg_conversations_timing_au ON conversations']) {
        await ds.query(`DROP TRIGGER IF EXISTS ${t}`);
      }
      await ds.query(`DROP TABLE conversation_events`);
      await ds.query(`ALTER TABLE messages DROP COLUMN tenant_id, DROP COLUMN reply_latency_ms, DROP COLUMN responder_kind`);
      await ds.query(`ALTER TABLE conversations DROP COLUMN tenant_id, DROP COLUMN first_inbound_at, DROP COLUMN last_inbound_at, DROP COLUMN last_response_at, DROP COLUMN awaiting_reply_since, DROP COLUMN first_response_at, DROP COLUMN first_response_kind, DROP COLUMN first_response_user_id, DROP COLUMN first_human_response_at, DROP COLUMN first_human_response_user_id, DROP COLUMN resolved_at, DROP COLUMN stats_dirty`);

      await addConversationTiming(ds, { concurrently: false });
      await addConversationTiming(ds, { concurrently: false }); // repetirla no cambia nada

      expect({ conv: await stats(conv.id), reply: await msg(reply.id), other: await stats(other.id) }).toEqual(expected);
      const opened = await ds.query(`SELECT count(*)::int AS n FROM conversation_events WHERE conversation_id = $1 AND type = 'opened'`, [conv.id]);
      expect(opened[0].n).toBe(1);

      // Las entidades y la base coinciden: `synchronize` no intentaría cambiar nada en estas tablas.
      // Las entidades ya incluyen la 015; al borrar `tenant_id` PostgreSQL se lleva sus índices, así que
      // se ejecuta la 015 a continuación, en el mismo orden que en un despliegue.
      await addConversationAssignment(ds, { concurrently: false });
      const pending = (await ds.driver.createSchemaBuilder().log()).upQueries.map((q) => q.query).filter((q) => /conversation|messages/.test(q));
      expect(pending).toEqual([]);
    });
  });
});
