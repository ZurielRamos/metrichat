/**
 * Atribución de conversiones (migración 016) sobre un PostgreSQL real: toque → conversión → envío,
 * anuncios de WhatsApp, envíos omitidos con motivo, deduplicación, conversión por estado, el worker,
 * el reporte por campaña y el rellenado de datos existentes. Se omite sin base de pruebas.
 */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { openTestDb, testDbEnabled, TestDb } from '../testing/test-db';
import { Tenant } from '../tenants/tenant.entity';
import { User } from '../users/user.entity';
import { ClientRecord } from '../records/record.entity';
import { Activity } from '../records/activity.entity';
import { Inbox } from '../chats/inbox.entity';
import { Conversation } from '../chats/conversation.entity';
import { Message } from '../chats/message.entity';
import { AdEvent } from './ad-event.entity';
import { ConversionEvent } from './conversion-event.entity';
import { AdPlatform } from './ad-platform.entity';
import { ConversionLog } from './conversion-log.entity';
import { ContactEvent } from './contact-event.entity';
import { WooHook } from './woo-hook.entity';
import {
  ConversionsService,
  conversionEventIdFor,
} from './conversions.service';
import { ContactEventsService } from './contact-events.service';
import { AdCampaignsService } from './ad-campaigns.service';
import { ConversionDispatchWorker } from './conversion-dispatch.worker';
import { addConversionAttribution } from '../migrations/016-conversion-attribution.migration';

const DAY = 24 * 60 * 60 * 1000;

(testDbEnabled ? describe : describe.skip)(
  'Atribución de conversiones (PostgreSQL)',
  () => {
    let db: TestDb;
    let ds: DataSource;
    let tenantId: string;
    let inboxId: string;
    let ana: string;
    let seq = 0;
    let queue: { add: jest.Mock };
    let conversions: ConversionsService;
    let contactEvents: ContactEventsService;
    let campaigns: AdCampaignsService;
    let meta: {
      send: jest.Mock;
      sendBusinessMessaging: jest.Mock;
      getWhatsAppDatasetId: jest.Mock;
    };
    let worker: ConversionDispatchWorker;

    const mk = <T>(entity: any, data: Record<string, unknown>) =>
      ds
        .getRepository(entity)
        .save(ds.getRepository(entity).create(data)) as Promise<T>;
    const contact = () =>
      mk<ClientRecord>(ClientRecord, {
        tenantId,
        firstName: `C${++seq}`,
        phone: `57300${seq}`,
      });
    const conversation = async (
      recordId: string,
      assignedUserId: string | null = null,
    ) => {
      const c = await mk<Conversation>(Conversation, {
        inboxId,
        contactId: `k${++seq}`,
        recordId,
        status: 'open',
        lastMessageAt: new Date(),
      });
      if (assignedUserId)
        await ds.query(
          `UPDATE conversations SET assigned_user_id = $1 WHERE id = $2`,
          [assignedUserId, c.id],
        );
      return c;
    };
    /** Toque con fecha controlada (created_at y expires_at). */
    const touch = async (
      data: Partial<AdEvent> & { recordId: string },
      ageDays = 1,
      windowDays = 28,
    ) => {
      const ev = await conversions.trackEvent({
        tenantId,
        platform: 'meta',
        ...(data as any),
      });
      const created = new Date(Date.now() - ageDays * DAY);
      await ds.query(
        `UPDATE ad_events SET created_at = $1, expires_at = $2 WHERE id = $3`,
        [created, new Date(created.getTime() + windowDays * DAY), ev.id],
      );
      return ev;
    };
    const rule = (data: Partial<ConversionEvent>) =>
      mk<ConversionEvent>(ConversionEvent, {
        tenantId,
        isActive: true,
        currency: 'COP',
        ...data,
      });
    const logsOf = (contactEventId: string) =>
      ds
        .getRepository(ConversionLog)
        .find({ where: { contactEventId }, order: { platform: 'ASC' } });
    /** El envío a plataformas corre en segundo plano tras registrar la conversión. */
    const waitForLogs = async (contactEventId: string, n: number) => {
      for (let i = 0; i < 50; i++) {
        const logs = await logsOf(contactEventId);
        if (logs.length >= n) return logs;
        await new Promise((r) => setTimeout(r, 20));
      }
      return logsOf(contactEventId);
    };

    beforeAll(async () => {
      db = await openTestDb();
      ds = db.ds;
      tenantId = (
        await mk<Tenant>(Tenant, {
          name: 'Cuenta',
          slug: 'cuenta-attr',
          isActive: true,
        })
      ).id;
      inboxId = (
        await mk<Inbox>(Inbox, {
          tenantId,
          name: 'WhatsApp',
          channel: 'whatsapp',
          wabaId: 'WABA1',
          accessToken: 'tok-wa',
        })
      ).id;
      ana = (
        await mk<User>(User, {
          name: 'Ana',
          email: 'ana@attr.dev',
          password: 'x',
        })
      ).id;

      queue = { add: jest.fn().mockResolvedValue(undefined) };
      conversions = new ConversionsService(
        ds.getRepository(AdEvent),
        ds.getRepository(ConversionEvent),
        ds.getRepository(AdPlatform),
        ds.getRepository(ConversionLog),
        {} as any,
        {} as any,
        {} as any,
        queue as any,
      );
      contactEvents = new ContactEventsService(
        ds.getRepository(ContactEvent),
        ds.getRepository(WooHook),
        ds.getRepository(Inbox),
        ds.getRepository(Conversation),
        ds.getRepository(Message),
        ds.getRepository(Activity),
        conversions,
        {} as any,
      );
      campaigns = new AdCampaignsService(ds);
      meta = {
        send: jest
          .fn()
          .mockResolvedValue({
            success: true,
            httpStatus: 200,
            responseBody: { events_received: 1 },
          }),
        sendBusinessMessaging: jest
          .fn()
          .mockResolvedValue({
            success: true,
            httpStatus: 200,
            responseBody: { events_received: 1 },
          }),
        getWhatsAppDatasetId: jest.fn().mockResolvedValue({ id: 'DS1' }),
      };
      worker = new ConversionDispatchWorker(
        ds.getRepository(AdEvent),
        ds.getRepository(ConversionEvent),
        ds.getRepository(AdPlatform),
        ds.getRepository(ConversionLog),
        ds.getRepository(Inbox),
        ds.getRepository(Conversation),
        meta as any,
        { send: jest.fn() } as any,
        { send: jest.fn() } as any,
      );

      await rule({
        triggerType: 'qualified',
        triggerValue: 'qualified',
        name: 'Lead calificado',
        platforms: ['meta'],
        metaEventName: 'Lead',
      });
      await rule({
        triggerType: 'purchase',
        triggerValue: 'purchase',
        name: 'Compra',
        platforms: ['meta', 'google'],
        metaEventName: 'Purchase',
        includeValue: true,
      });
      await rule({
        triggerType: 'status_changed',
        triggerValue: 'venta',
        name: 'Venta cerrada',
        platforms: ['meta'],
        metaEventName: 'Purchase',
        defaultValue: 50000,
      });
    });

    afterAll(async () => {
      await db?.close();
    });

    beforeEach(() => queue.add.mockClear());

    it('anuncio de WhatsApp: varias conversiones se atribuyen al mismo toque, con conversación y agente', async () => {
      const rec = await contact();
      const conv = await conversation(rec.id, ana);
      const ad = await touch({
        recordId: rec.id,
        clickId: 'CTWA-1',
        clickIdType: 'ctwa_clid',
        entryPoint: 'whatsapp_ad',
        conversationId: conv.id,
        adId: 'AD-1',
        campaignId: 'CMP-1',
        campaignName: 'Black Friday',
        metadata: { inboxId, headline: 'Oferta' },
      });

      const lead = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'qualified',
        name: 'Lead',
      });
      const sale = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'purchase',
        name: 'Compra',
        value: 120000,
      });

      for (const ev of [lead, sale]) {
        expect(ev.adEventId).toBe(ad.id);
        expect(ev.attributionReason).toBe('paid_touch');
        expect(ev.attributionModel).toBe('last_paid_touch');
        expect(ev.conversationId).toBe(conv.id);
        expect(ev.agentId).toBe(ana);
      }

      const leadLogs = await waitForLogs(lead.id, 1);
      expect(leadLogs).toHaveLength(1);
      expect(leadLogs[0]).toMatchObject({
        platform: 'meta',
        status: 'queued',
        adEventId: ad.id,
        adPlatformId: null, // WhatsApp: usa el token del canal
        eventName: 'Lead',
      });
      expect(leadLogs[0].eventId).toBe(
        conversionEventIdFor(lead.id, leadLogs[0].conversionEventId!),
      );

      // La compra va a Meta (anuncio) y Google (sin toque de Google: se omite con motivo).
      const saleLogs = await waitForLogs(sale.id, 2);
      expect(saleLogs.map((l) => [l.platform, l.status, l.skipReason])).toEqual(
        [
          ['google', 'skipped', 'no_touch'],
          ['meta', 'queued', null],
        ],
      );
      expect(Number(saleLogs[1].value)).toBe(120000);
    });

    it('el toque pagado gana sobre uno orgánico más reciente', async () => {
      const rec = await contact();
      const paid = await touch(
        { recordId: rec.id, clickId: 'fb1', clickIdType: 'fbclid' },
        5,
      );
      await touch(
        {
          recordId: rec.id,
          platform: 'organic',
          utmSource: 'google',
          utmMedium: 'organic',
        } as any,
        1,
      );
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'custom',
        name: 'X',
      });
      expect(ev.adEventId).toBe(paid.id);
      expect(ev.attributionReason).toBe('paid_touch');
    });

    it('solo hay toques orgánicos: se atribuye al último y se marca organic_touch', async () => {
      const rec = await contact();
      const org = await touch(
        { recordId: rec.id, platform: 'organic' } as any,
        1,
        30,
      );
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'custom',
        name: 'X',
      });
      expect(ev.adEventId).toBe(org.id);
      expect(ev.attributionReason).toBe('organic_touch');
    });

    it('toque fuera de su ventana: sin atribución y el envío queda omitido por no_touch', async () => {
      const rec = await contact();
      await touch(
        { recordId: rec.id, clickId: 'fb-old', clickIdType: 'fbclid' },
        40,
        28,
      );
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'qualified',
        name: 'Lead',
      });
      expect(ev.adEventId).toBeNull();
      expect(ev.attributionReason).toBe('no_touch');
      const logs = await waitForLogs(ev.id, 1);
      expect(logs[0]).toMatchObject({
        platform: 'meta',
        status: 'skipped',
        skipReason: 'no_touch',
        adEventId: null,
      });
      expect(queue.add).not.toHaveBeenCalled();
    });

    it('toque web de Meta sin Meta Ads conectado: omitido por no_platform_connected', async () => {
      const rec = await contact();
      await touch({ recordId: rec.id, clickId: 'fb2', clickIdType: 'fbclid' });
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'qualified',
        name: 'Lead',
      });
      const logs = await waitForLogs(ev.id, 1);
      expect(logs[0]).toMatchObject({
        status: 'skipped',
        skipReason: 'no_platform_connected',
      });
    });

    it('reprocesar la misma conversión no duplica envíos y usa el log como jobId', async () => {
      const rec = await contact();
      await touch({
        recordId: rec.id,
        clickId: 'CTWA-2',
        clickIdType: 'ctwa_clid',
        metadata: { inboxId },
      });
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'qualified',
        name: 'Lead',
      });
      const [first] = await waitForLogs(ev.id, 1);
      await conversions.dispatchConversion({
        tenantId,
        recordId: rec.id,
        triggerType: 'qualified',
        triggerValue: 'qualified',
        contactEventId: ev.id,
      });
      const logs = await logsOf(ev.id);
      expect(logs).toHaveLength(1);
      expect(logs[0].id).toBe(first.id);
      const jobIds = queue.add.mock.calls.map((c) => c[2].jobId);
      expect(jobIds.every((id) => id === first.id)).toBe(true);
      expect(queue.add.mock.calls[0][1]).toMatchObject({
        logId: first.id,
        eventId: first.eventId,
      });
    });

    it('cambio de estado con regla: se registra como conversión atribuida; sin regla, no', async () => {
      const rec = await contact();
      const ad = await touch({
        recordId: rec.id,
        clickId: 'CTWA-3',
        clickIdType: 'ctwa_clid',
        metadata: { inboxId },
      });
      const ev = await contactEvents.recordStatusConversion({
        tenantId,
        recordId: rec.id,
        status: 'venta',
        actorId: ana,
      });
      expect(ev).toMatchObject({
        type: 'status_change',
        name: 'Venta cerrada',
        source: 'status_change',
        adEventId: ad.id,
      });
      expect(Number(ev!.value)).toBe(50000);
      const logs = await waitForLogs(ev!.id, 1);
      expect(logs[0]).toMatchObject({
        status: 'queued',
        eventName: 'Purchase',
      });
      expect(
        await contactEvents.recordStatusConversion({
          tenantId,
          recordId: rec.id,
          status: 'perdido',
        }),
      ).toBeNull();
    });

    it('worker: envía el anuncio de WhatsApp al dataset del WABA, guarda el dataset y marca el resultado', async () => {
      const rec = await contact();
      const conv = await conversation(rec.id);
      const ad = await touch({
        recordId: rec.id,
        clickId: 'CTWA-4',
        clickIdType: 'ctwa_clid',
        conversationId: conv.id,
      });
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'purchase',
        name: 'Compra',
        value: 99,
      });
      await waitForLogs(ev.id, 2);
      const job = queue.add.mock.calls.find(
        (c) => c[1].platform === 'meta',
      )![1];

      await worker.process({
        data: job,
        attemptsMade: 0,
        id: job.logId,
      } as any);
      expect(meta.getWhatsAppDatasetId).toHaveBeenCalledWith('WABA1', 'tok-wa');
      expect(meta.sendBusinessMessaging).toHaveBeenCalledWith(
        expect.objectContaining({
          datasetId: 'DS1',
          wabaId: 'WABA1',
          ctwaClid: 'CTWA-4',
          eventName: 'Purchase',
          eventId: job.eventId,
          value: 99,
        }),
      );
      const log = await ds
        .getRepository(ConversionLog)
        .findOneByOrFail({ id: job.logId });
      expect(log).toMatchObject({
        status: 'success',
        attempts: 1,
        httpStatus: 200,
      });
      expect(
        (await ds.getRepository(ContactEvent).findOneByOrFail({ id: ev.id }))
          .dispatched,
      ).toBe(true);
      expect(
        (await ds.getRepository(Inbox).findOneByOrFail({ id: inboxId }))
          .metadata?.metaDatasetId,
      ).toBe('DS1');
      expect(
        (await ds.getRepository(AdEvent).findOneByOrFail({ id: ad.id }))
          .convertedAt,
      ).not.toBeNull();

      // Un reintento del mismo job no vuelve a enviar.
      meta.sendBusinessMessaging.mockClear();
      await worker.process({
        data: job,
        attemptsMade: 1,
        id: job.logId,
      } as any);
      expect(meta.sendBusinessMessaging).not.toHaveBeenCalled();
    });

    it('worker: error 4xx queda como failed con el mensaje; 5xx se reintenta', async () => {
      const rec = await contact();
      await touch({
        recordId: rec.id,
        clickId: 'CTWA-5',
        clickIdType: 'ctwa_clid',
        metadata: { inboxId },
      });
      const ev = await contactEvents.create({
        tenantId,
        recordId: rec.id,
        type: 'qualified',
        name: 'Lead',
      });
      const [log] = await waitForLogs(ev.id, 1);
      const job = queue.add.mock.calls.find((c) => c[1].logId === log.id)![1];

      meta.sendBusinessMessaging.mockResolvedValueOnce({
        success: false,
        httpStatus: 400,
        responseBody: {},
        error: 'Permiso faltante',
      });
      await worker.process({ data: job, attemptsMade: 0 } as any);
      expect(
        await ds.getRepository(ConversionLog).findOneByOrFail({ id: log.id }),
      ).toMatchObject({
        status: 'failed',
        errorMessage: 'Permiso faltante',
        attempts: 1,
      });

      meta.sendBusinessMessaging.mockResolvedValueOnce({
        success: false,
        httpStatus: 503,
        responseBody: null,
        error: 'caído',
      });
      await expect(
        worker.process({ data: job, attemptsMade: 1 } as any),
      ).rejects.toThrow('503');
      expect(
        (await ds.getRepository(ConversionLog).findOneByOrFail({ id: log.id }))
          .attempts,
      ).toBe(2);
    });

    it('reporte por campaña: agrupa toques, contactos, conversiones e ingresos; el detalle lista anuncios y envíos', async () => {
      const recA = await contact();
      const recB = await contact();
      const convA = await conversation(recA.id, ana);
      await touch({
        recordId: recA.id,
        clickId: 'C-A',
        clickIdType: 'ctwa_clid',
        conversationId: convA.id,
        adId: 'AD-9',
        adName: 'Video',
        campaignId: 'CMP-9',
        campaignName: 'Navidad',
        metadata: { inboxId, headline: 'Regalos' },
      });
      await touch({
        recordId: recB.id,
        clickId: 'C-B',
        clickIdType: 'ctwa_clid',
        adId: 'AD-10',
        campaignId: 'CMP-9',
        campaignName: 'Navidad',
        metadata: { inboxId },
      });
      await touch({
        recordId: recB.id,
        clickId: 'g1',
        clickIdType: 'gclid',
        platform: 'google',
        utmCampaign: 'Search Marca',
      } as any);
      await contactEvents.create({
        tenantId,
        recordId: recA.id,
        type: 'purchase',
        name: 'Compra',
        value: 1000,
      });
      await contactEvents.create({
        tenantId,
        recordId: recA.id,
        type: 'purchase',
        name: 'Compra',
        value: 500,
      });

      const { data } = await campaigns.list({ tenantId });
      const navidad = data.find((c) => c.key === 'CMP-9')!;
      expect(navidad).toMatchObject({
        platform: 'meta',
        name: 'Navidad',
        identifiedBy: 'campaign_id',
        touches: 2,
        contacts: 2,
        conversations: 1,
        ads: 2,
        conversions: 2,
        convertedContacts: 1,
        revenue: { COP: 1500 },
      });
      expect(navidad.conversionRate).toBe(0.5);
      // Google sin campaign_id: la campaña se identifica por utm_campaign.
      expect(data.find((c) => c.platform === 'google')).toMatchObject({
        key: 'utm:search marca',
        name: 'Search Marca',
        identifiedBy: 'utm_campaign',
      });

      const detail = await campaigns.detail({
        tenantId,
        platform: 'meta',
        key: 'CMP-9',
      });
      expect(detail.summary.conversions).toBe(2);
      const video = detail.ads.find((a) => a.adId === 'AD-9')!;
      expect(video).toMatchObject({
        adName: 'Video',
        headline: 'Regalos',
        touches: 1,
        conversions: 2,
        revenue: { COP: 1500 },
      });
      expect(detail.agents).toEqual([
        expect.objectContaining({
          agentId: ana,
          agentName: 'Ana',
          conversions: 2,
          revenue: { COP: 1500 },
        }),
      ]);
      expect(detail.conversions).toHaveLength(2);
      expect(detail.conversions[0]).toMatchObject({
        recordId: recA.id,
        conversationId: convA.id,
        agentName: 'Ana',
        adId: 'AD-9',
      });
      await waitForLogs(detail.conversions[0].id, 2);
      const again = await campaigns.detail({
        tenantId,
        platform: 'meta',
        key: 'CMP-9',
      });
      expect(
        again.conversions[0].dispatches.map((d: any) => d.platform).sort(),
      ).toEqual(['google', 'meta']);
      expect(detail.contacts.map((c) => c.recordId).sort()).toEqual(
        [recA.id, recB.id].sort(),
      );
      expect(detail.daily.reduce((n, d) => n + d.touches, 0)).toBe(2);
    });

    it('el reporte exige la cuenta y valida el rango', async () => {
      await expect(campaigns.list({ tenantId: '' })).rejects.toThrow(
        'tenantId',
      );
      await expect(
        campaigns.list({ tenantId, from: '2026-02-01', to: '2026-01-01' }),
      ).rejects.toThrow('anterior');
    });

    it('migración: corrige toques de WhatsApp guardados como fbclid y atribuye conversiones existentes', async () => {
      const rec = await contact();
      const conv = await conversation(rec.id, ana);
      const [legacy] = await ds.query(
        `INSERT INTO ad_events (tenant_id, record_id, platform, click_id, click_id_type, utm_source, utm_medium, utm_campaign, metadata, status, expires_at, created_at)
       VALUES ($1, $2, 'meta', 'CTWA-OLD', 'fbclid', 'meta', 'paid', 'Titular viejo',
               $3::jsonb, 'converted', now() + interval '20 days', now() - interval '2 days') RETURNING id`,
        [
          tenantId,
          rec.id,
          JSON.stringify({
            ctwaClid: 'CTWA-OLD',
            sourceType: 'ad',
            sourceId: 'AD-OLD',
            headline: 'Titular viejo',
            conversationId: conv.id,
          }),
        ],
      );
      const [web] = await ds.query(
        `INSERT INTO ad_events (tenant_id, record_id, platform, click_id, click_id_type, utm_campaign, session_id, metadata, status, expires_at, created_at)
       VALUES ($1, $2, 'google', 'g-old', 'gclid', 'Marca', 'trk_7', '{"campaignId":"G-1","adId":"G-AD"}'::jsonb, 'active', now() + interval '80 days', now() - interval '3 days') RETURNING id`,
        [tenantId, rec.id],
      );
      const [old] = await ds.query(
        `INSERT INTO contact_events (tenant_id, record_id, type, name, currency, source, created_at)
       VALUES ($1, $2, 'purchase', 'Compra vieja', 'COP', 'api', now() - interval '1 day') RETURNING id`,
        [tenantId, rec.id],
      );

      await addConversionAttribution(ds, { concurrently: false });
      await addConversionAttribution(ds, { concurrently: false }); // idempotente

      const [ae] = await ds.query(`SELECT * FROM ad_events WHERE id = $1`, [
        legacy.id,
      ]);
      expect(ae).toMatchObject({
        click_id_type: 'ctwa_clid',
        entry_point: 'whatsapp_ad',
        ad_id: 'AD-OLD',
        utm_campaign: null,
        utm_content: 'Titular viejo',
        conversation_id: conv.id,
      });
      const [w] = await ds.query(`SELECT * FROM ad_events WHERE id = $1`, [
        web.id,
      ]);
      expect(w).toMatchObject({
        entry_point: 'web',
        campaign_id: 'G-1',
        ad_id: 'G-AD',
        campaign_name: 'Marca',
      });

      const [ce] = await ds.query(
        `SELECT * FROM contact_events WHERE id = $1`,
        [old.id],
      );
      // Ambos toques son pagados: gana el más reciente (el de WhatsApp, hace 2 días).
      expect(ce).toMatchObject({
        ad_event_id: legacy.id,
        attribution_model: 'last_paid_touch',
        attribution_reason: 'paid_touch',
        conversation_id: conv.id,
        agent_id: ana,
      });
    });
  },
);
