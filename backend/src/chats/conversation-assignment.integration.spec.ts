/**
 * Asignación por conversación (migración 015) sobre un PostgreSQL real: herencia del contacto,
 * transferencias con historial, autor y motivo, asignación al responder, reapertura, equipos y la
 * migración sobre datos existentes. Se omite sin base de pruebas (ver testing/test-db.ts).
 */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { User } from '../users/user.entity';
import { Team } from '../teams/team.entity';
import { TeamMember } from '../teams/team-member.entity';
import { ClientRecord } from '../records/record.entity';
import { Inbox } from './inbox.entity';
import { Conversation } from './conversation.entity';
import { Message } from './message.entity';
import { withAssignmentContext } from '../common/assignment-context';
import {
  TIMING_FUNCTIONS_SQL,
  TIMING_SCHEMA_SQL,
  TIMING_TRIGGERS_SQL,
} from '../migrations/014-conversation-timing.sql';
import {
  ASSIGNMENT_FUNCTIONS_SQL,
  ASSIGNMENT_SCHEMA_SQL,
  ASSIGNMENT_TRIGGERS_SQL,
} from '../migrations/015-conversation-assignment.sql';
import { addConversationAssignment } from '../migrations/015-conversation-assignment.migration';

(testDbEnabled ? describe : describe.skip)(
  'Asignación por conversación (PostgreSQL)',
  () => {
    let db: TestDb;
    let ds: DataSource;
    let tenantId: string;
    let inboxId: string;
    let ana: string; // en un solo equipo (Ventas)
    let beto: string; // en dos equipos: no se adivina su equipo
    let caro: string; // sin equipo
    let ventas: string;
    let soporte: string;
    let seq = 0;

    const mk = <T>(entity: any, data: Record<string, unknown>) =>
      ds
        .getRepository(entity)
        .save(ds.getRepository(entity).create(data)) as Promise<T>;
    const contact = (data: Partial<ClientRecord> = {}) =>
      mk<ClientRecord>(ClientRecord, {
        tenantId,
        firstName: `C${++seq}`,
        ...data,
      });
    const conversation = (recordId: string | null, status = 'open') =>
      mk<Conversation>(Conversation, {
        inboxId,
        contactId: `k${++seq}`,
        recordId,
        status,
      });
    const reply = (
      conversationId: string,
      senderId: string | null,
      extra: Partial<Message> = {},
    ) =>
      mk<Message>(Message, {
        conversationId,
        direction: 'outbound',
        messageType: 'text',
        content: 'hola',
        senderId,
        ...extra,
      });
    const setContact = (id: string, data: Partial<ClientRecord>) =>
      ds.getRepository(ClientRecord).update(id, data);

    const current = async (id: string) =>
      (
        await ds.query(
          `SELECT assigned_user_id, assigned_team_id, assigned_at FROM conversations WHERE id = $1`,
          [id],
        )
      )[0];
    const history = (id: string) =>
      ds.query(
        `SELECT user_id, team_id, reason, actor_type, actor_id, ended_at IS NOT NULL AS ended, tenant_id
         FROM conversation_assignments WHERE conversation_id = $1 ORDER BY started_at, ended_at NULLS LAST`,
        [id],
      );

    beforeAll(async () => {
      db = await openTestDb();
      ds = db.ds;
      for (const sql of [
        ...TIMING_SCHEMA_SQL,
        ...TIMING_FUNCTIONS_SQL,
        ...TIMING_TRIGGERS_SQL,
        ...ASSIGNMENT_SCHEMA_SQL,
        ...ASSIGNMENT_FUNCTIONS_SQL,
        ...ASSIGNMENT_TRIGGERS_SQL,
      ]) {
        await ds.query(sql);
      }
      tenantId = (
        await mk<Tenant>(Tenant, {
          name: 'Cuenta',
          slug: 'cuenta',
          isActive: true,
        })
      ).id;
      const other = (
        await mk<Tenant>(Tenant, { name: 'Otra', slug: 'otra', isActive: true })
      ).id;
      inboxId = (
        await mk<Inbox>(Inbox, {
          tenantId,
          name: 'WhatsApp',
          channel: 'whatsapp',
        })
      ).id;
      ana = (
        await mk<User>(User, { name: 'Ana', email: 'ana@t.dev', password: 'x' })
      ).id;
      beto = (
        await mk<User>(User, {
          name: 'Beto',
          email: 'beto@t.dev',
          password: 'x',
        })
      ).id;
      caro = (
        await mk<User>(User, {
          name: 'Caro',
          email: 'caro@t.dev',
          password: 'x',
        })
      ).id;
      ventas = (await mk<Team>(Team, { tenantId, name: 'Ventas' })).id;
      soporte = (await mk<Team>(Team, { tenantId, name: 'Soporte' })).id;
      const ajeno = (
        await mk<Team>(Team, { tenantId: other, name: 'De otra cuenta' })
      ).id;
      await mk(TeamMember, { teamId: ventas, userId: ana });
      await mk(TeamMember, { teamId: ajeno, userId: ana }); // un equipo de otra cuenta no cuenta
      await mk(TeamMember, { teamId: ventas, userId: beto });
      await mk(TeamMember, { teamId: soporte, userId: beto });
    });

    afterAll(async () => {
      await db?.close();
    });

    it('una conversación nueva hereda el agente del contacto, con su único equipo, y abre el historial', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      const now = await current(c.id);
      expect(now).toMatchObject({
        assigned_user_id: ana,
        assigned_team_id: ventas,
      });
      expect(now.assigned_at).not.toBeNull();
      expect(await history(c.id)).toEqual([
        {
          user_id: ana,
          team_id: ventas,
          reason: 'contact_owner',
          actor_type: null,
          actor_id: null,
          ended: false,
          tenant_id: tenantId,
        },
      ]);
    });

    it('sin agente en el contacto la conversación queda sin asignar y sin historial', async () => {
      const c = await conversation((await contact()).id);
      expect(await current(c.id)).toMatchObject({
        assigned_user_id: null,
        assigned_team_id: null,
        assigned_at: null,
      });
      expect(await history(c.id)).toEqual([]);
    });

    it('si el agente está en varios equipos no se adivina el equipo; el del contacto manda', async () => {
      const c1 = await conversation((await contact({ assignedTo: beto })).id);
      expect(await current(c1.id)).toMatchObject({
        assigned_user_id: beto,
        assigned_team_id: null,
      });
      const c2 = await conversation(
        (await contact({ assignedTo: beto, assignedTeamId: soporte })).id,
      );
      expect(await current(c2.id)).toMatchObject({
        assigned_user_id: beto,
        assigned_team_id: soporte,
      });
    });

    it('reasignar el contacto transfiere sus conversaciones abiertas y cierra el periodo anterior; las resueltas no cambian', async () => {
      const k = await contact({ assignedTo: ana });
      const open = await conversation(k.id);
      const resolved = await conversation(k.id);
      await ds
        .getRepository(Conversation)
        .update(resolved.id, { status: 'resolved' });
      await setContact(k.id, { assignedTo: caro });

      expect(await current(open.id)).toMatchObject({
        assigned_user_id: caro,
        assigned_team_id: null,
      });
      expect(
        (await history(open.id)).map((h: any) => [
          h.user_id,
          h.reason,
          h.ended,
        ]),
      ).toEqual([
        [ana, 'contact_owner', true],
        [caro, 'contact_assignment', false],
      ]);
      expect(await current(resolved.id)).toMatchObject({
        assigned_user_id: ana,
      });
    });

    it('con contexto queda constancia del motivo y de quién transfirió', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      await withAssignmentContext(
        ds,
        { reason: 'contact_assignment', actorType: 'user', actorId: beto },
        (m) => m.getRepository(ClientRecord).update(k.id, { assignedTo: caro }),
      );
      const last = (await history(c.id)).at(-1);
      expect(last).toMatchObject({
        user_id: caro,
        reason: 'contact_assignment',
        actor_type: 'user',
        actor_id: beto,
      });
    });

    it('el contexto no se filtra a operaciones posteriores de la misma conexión', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      await withAssignmentContext(
        ds,
        { reason: 'flow', actorType: 'flow' },
        (m) => m.getRepository(ClientRecord).update(k.id, { assignedTo: caro }),
      );
      await setContact(k.id, { assignedTo: ana }); // fuera de contexto
      expect((await history(c.id)).at(-1)).toMatchObject({
        user_id: ana,
        reason: 'contact_assignment',
        actor_type: null,
        actor_id: null,
      });
    });

    it('quitar el agente del contacto deja la conversación sin asignar y cierra el periodo', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      await setContact(k.id, { assignedTo: null as any });
      expect(await current(c.id)).toMatchObject({
        assigned_user_id: null,
        assigned_team_id: null,
        assigned_at: null,
      });
      expect((await history(c.id)).map((h: any) => h.ended)).toEqual([true]);
    });

    it('si responde un agente en una conversación sin asignar, queda asignada a él', async () => {
      const c = await conversation(null);
      await reply(c.id, ana);
      expect(await current(c.id)).toMatchObject({
        assigned_user_id: ana,
        assigned_team_id: ventas,
      });
      expect(await history(c.id)).toEqual([
        {
          user_id: ana,
          team_id: ventas,
          reason: 'auto_reply',
          actor_type: 'user',
          actor_id: ana,
          ended: false,
          tenant_id: tenantId,
        },
      ]);
    });

    it('responder en una conversación ya asignada no la quita a su agente', async () => {
      const c = await conversation((await contact({ assignedTo: ana })).id);
      await reply(c.id, beto);
      expect(await current(c.id)).toMatchObject({ assigned_user_id: ana });
      expect(await history(c.id)).toHaveLength(1);
    });

    it('las notas internas, campañas y mensajes sin agente no asignan', async () => {
      const c = await conversation(null);
      await reply(c.id, ana, { messageType: 'note' });
      await reply(c.id, ana, { source: 'campaign' });
      await reply(c.id, null);
      await mk<Message>(Message, {
        conversationId: c.id,
        direction: 'inbound',
        messageType: 'text',
        content: 'hola',
      });
      expect(await current(c.id)).toMatchObject({ assigned_user_id: null });
    });

    it('una conversación en cola de equipo conserva el equipo cuando la toma un agente', async () => {
      const c = await conversation(
        (await contact({ assignedTeamId: soporte })).id,
      );
      expect(await current(c.id)).toMatchObject({
        assigned_user_id: null,
        assigned_team_id: soporte,
      });
      await reply(c.id, ana);
      expect(await current(c.id)).toMatchObject({
        assigned_user_id: ana,
        assigned_team_id: soporte,
      });
      expect(
        (await history(c.id)).map((h: any) => [h.user_id, h.team_id, h.reason]),
      ).toEqual([
        [null, soporte, 'contact_owner'],
        [ana, soporte, 'auto_reply'],
      ]);
    });

    it('al reabrir toma el agente actual del contacto', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      await ds.getRepository(Conversation).update(c.id, { status: 'resolved' });
      await setContact(k.id, { assignedTo: caro }); // resuelta: no cambia
      expect(await current(c.id)).toMatchObject({ assigned_user_id: ana });
      await ds.getRepository(Conversation).update(c.id, { status: 'open' });
      expect(await current(c.id)).toMatchObject({ assigned_user_id: caro });
      expect((await history(c.id)).at(-1)).toMatchObject({
        user_id: caro,
        reason: 'reopened',
      });
    });

    it('al vincular un contacto con agente a una conversación sin contacto, toma su agente', async () => {
      const c = await conversation(null);
      const k = await contact({ assignedTo: ana });
      await ds.getRepository(Conversation).update(c.id, { recordId: k.id });
      expect(await current(c.id)).toMatchObject({ assigned_user_id: ana });
      expect((await history(c.id)).at(-1)).toMatchObject({
        reason: 'contact_linked',
      });
    });

    it('guardar una conversación cargada antes de una transferencia no la revierte', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      const stale = await ds
        .getRepository(Conversation)
        .findOneByOrFail({ id: c.id });
      await setContact(k.id, { assignedTo: caro });
      stale.lastMessage = 'hola';
      await ds.getRepository(Conversation).save(stale);
      expect(await current(c.id)).toMatchObject({ assigned_user_id: caro });
    });

    it('nunca hay dos periodos abiertos y al borrar la conversación se borra su historial', async () => {
      const k = await contact({ assignedTo: ana });
      const c = await conversation(k.id);
      for (const u of [caro, ana, caro])
        await setContact(k.id, { assignedTo: u });
      const open = (await history(c.id)).filter((h: any) => !h.ended);
      expect(open).toHaveLength(1);
      await ds.getRepository(Conversation).delete(c.id);
      expect(await history(c.id)).toEqual([]);
    });

    it('la migración asigna las abiertas existentes, deja las resueltas, es repetible y deja el esquema igual que las entidades', async () => {
      // Estado previo a la 015: sin triggers de asignación ni sus columnas.
      for (const t of [
        'trg_conversations_assign_bi ON conversations',
        'trg_conversations_assign_ai ON conversations',
        'trg_conversations_assign_bu ON conversations',
        'trg_clients_assign_au ON clients',
        'trg_messages_assign_ai ON messages',
      ]) {
        await ds.query(`DROP TRIGGER IF EXISTS ${t}`);
      }
      await ds.query(`DROP TABLE conversation_assignments`);
      await ds.query(
        `ALTER TABLE conversations DROP COLUMN assigned_user_id, DROP COLUMN assigned_team_id, DROP COLUMN assigned_at`,
      );
      await ds.query(
        `ALTER TABLE conversations ADD COLUMN assigned_user_id uuid, ADD COLUMN assigned_team_id uuid, ADD COLUMN assigned_at timestamptz`,
      );
      const k = await contact({ assignedTo: ana });
      const open = await conversation(k.id);
      const resolved = await conversation(k.id, 'resolved');
      const orphan = await conversation(null);
      await ds.query(
        `ALTER TABLE conversations DROP COLUMN assigned_user_id, DROP COLUMN assigned_team_id, DROP COLUMN assigned_at`,
      );

      await addConversationAssignment(ds, { concurrently: false });
      await addConversationAssignment(ds, { concurrently: false });

      expect(await current(open.id)).toMatchObject({
        assigned_user_id: ana,
        assigned_team_id: ventas,
      });
      expect(await history(open.id)).toEqual([
        {
          user_id: ana,
          team_id: ventas,
          reason: 'backfill',
          actor_type: null,
          actor_id: null,
          ended: false,
          tenant_id: tenantId,
        },
      ]);
      expect(await current(resolved.id)).toMatchObject({
        assigned_user_id: null,
      });
      expect(await current(orphan.id)).toMatchObject({
        assigned_user_id: null,
      });

      // Tras la migración, los triggers vuelven a funcionar.
      await setContact(k.id, { assignedTo: caro });
      expect(await current(open.id)).toMatchObject({ assigned_user_id: caro });

      const pending = (await ds.driver.createSchemaBuilder().log()).upQueries
        .map((q) => q.query)
        .filter((q) => /conversation/.test(q));
      expect(pending).toEqual([]);
    });

    it('la migración se niega a correr sin la 014', async () => {
      await ds.query(
        `DROP TRIGGER IF EXISTS trg_conversations_timing_bi ON conversations`,
      );
      await expect(
        addConversationAssignment(ds, { concurrently: false }),
      ).rejects.toThrow(/requiere la 014/);
      await ds.query(
        TIMING_TRIGGERS_SQL.find((s) =>
          s.includes('CREATE TRIGGER trg_conversations_timing_bi'),
        )!,
      );
    });
  },
);
