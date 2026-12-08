import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AdEvent } from './ad-event.entity';
import { ConversionEvent } from './conversion-event.entity';
import { AdPlatform } from './ad-platform.entity';
import { ConversionLog } from './conversion-log.entity';
import { MetaDispatcher } from './dispatchers/meta.dispatcher';
import { GoogleDispatcher } from './dispatchers/google.dispatcher';
import { TikTokDispatcher } from './dispatchers/tiktok.dispatcher';
import { Inbox } from '../chats/inbox.entity';
import { Conversation } from '../chats/conversation.entity';

export interface ConversionDispatchJobData {
  /** Fila de conversion_logs que este envío actualiza. */
  logId: string;
  tenantId: string;
  recordId: string;
  conversionEventId: string;
  adEventId: string;
  /** null en anuncios de WhatsApp: se usa el token del canal. */
  adPlatformId: string | null;
  platform: string;
  email?: string;
  phone?: string;
  value?: number;
  /** Momento de la conversión (segundos). */
  eventTime: number;
  /** ID estable para deduplicar en la plataforma. */
  eventId: string;
}

type SendResult = { success: boolean; httpStatus: number; responseBody: any; error?: string };

@Processor('conversion-dispatch', {
  concurrency: 5,
  limiter: { max: 10, duration: 1000 },
})
export class ConversionDispatchWorker extends WorkerHost {
  private readonly logger = new Logger(ConversionDispatchWorker.name);

  constructor(
    @InjectRepository(AdEvent)
    private readonly adEventRepo: Repository<AdEvent>,
    @InjectRepository(ConversionEvent)
    private readonly conversionEventRepo: Repository<ConversionEvent>,
    @InjectRepository(AdPlatform)
    private readonly adPlatformRepo: Repository<AdPlatform>,
    @InjectRepository(ConversionLog)
    private readonly conversionLogRepo: Repository<ConversionLog>,
    @InjectRepository(Inbox)
    private readonly inboxRepo: Repository<Inbox>,
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
    private readonly metaDispatcher: MetaDispatcher,
    private readonly googleDispatcher: GoogleDispatcher,
    private readonly tiktokDispatcher: TikTokDispatcher,
  ) {
    super();
  }

  async process(job: Job<ConversionDispatchJobData>): Promise<void> {
    const { logId, conversionEventId, adEventId, adPlatformId, platform } = job.data;
    const log = logId ? await this.conversionLogRepo.findOneBy({ id: logId }) : null;
    if (!log) {
      this.logger.warn(`[Worker] Job ${job.id} sin log (formato anterior o log borrado), se omite`);
      return;
    }
    if (log.status === 'success') return;

    this.logger.log(`[Worker] Enviando conversión a ${platform} (intento ${job.attemptsMade + 1}, log ${log.id})`);
    const [convEvent, adEvent, platformConfig] = await Promise.all([
      this.conversionEventRepo.findOneBy({ id: conversionEventId }),
      this.adEventRepo.findOneBy({ id: adEventId }),
      adPlatformId ? this.adPlatformRepo.findOneBy({ id: adPlatformId }) : Promise.resolve(null),
    ]);
    if (!convEvent || !adEvent) {
      await this.finish(log, { success: false, httpStatus: 0, responseBody: null, error: 'Regla o toque eliminados' });
      return;
    }

    let result: SendResult;
    try {
      result = await this.send(job.data, convEvent, adEvent, platformConfig);
    } catch (err: any) {
      result = { success: false, httpStatus: 0, responseBody: null, error: err?.message || String(err) };
    }
    await this.finish(log, result);

    if (result.success) {
      if (adPlatformId) {
        await this.adPlatformRepo.update(adPlatformId, {
          lastSentAt: new Date(),
          totalSent: () => 'total_sent + 1',
        } as any);
      }
      // El toque sigue disponible para otras conversiones; solo se marca la primera vez que convirtió.
      await this.adEventRepo
        .createQueryBuilder()
        .update(AdEvent)
        .set({ status: 'converted', convertedAt: () => 'COALESCE(converted_at, now())' } as any)
        .where('id = :id', { id: adEventId })
        .execute();
      if (log.contactEventId) {
        await this.conversionLogRepo.manager.query(
          `UPDATE contact_events SET dispatched = true, dispatched_at = COALESCE(dispatched_at, now()) WHERE id = $1`,
          [log.contactEventId],
        );
      }
      this.logger.log(`[Worker] Conversión enviada a ${platform}`);
      return;
    }
    // 5xx o red: se lanza para que BullMQ reintente. 4xx (credenciales, datos) no se reintenta.
    if (result.httpStatus >= 500 || result.httpStatus === 0) {
      throw new Error(`${platform} respondió ${result.httpStatus}: ${result.error}`);
    }
    this.logger.warn(`[Worker] Error no reintentable de ${platform}: ${result.error}`);
  }

  private async finish(log: ConversionLog, result: SendResult): Promise<void> {
    await this.conversionLogRepo.update(log.id, {
      status: result.success ? 'success' : 'failed',
      httpStatus: result.httpStatus,
      responseBody: result.responseBody,
      errorMessage: result.error || null,
      attempts: () => 'attempts + 1',
    } as any);
  }

  private async send(
    data: ConversionDispatchJobData,
    convEvent: ConversionEvent,
    adEvent: AdEvent,
    platformConfig: AdPlatform | null,
  ): Promise<SendResult> {
    const { platform, email, phone, eventTime, eventId } = data;
    const convValue = data.value ?? (convEvent.defaultValue ? Number(convEvent.defaultValue) : undefined);

    if (platform === 'meta' && adEvent.clickIdType === 'ctwa_clid' && adEvent.clickId) {
      return this.sendWhatsAppAd(data, convEvent, adEvent, convValue);
    }
    if (!platformConfig) {
      return { success: false, httpStatus: 400, responseBody: null, error: 'Plataforma no conectada' };
    }
    if (platform === 'meta') {
      return this.metaDispatcher.send({
        pixelId: platformConfig.credentials.pixelId,
        accessToken: platformConfig.credentials.accessToken,
        testEventCode: platformConfig.credentials.testEventCode,
        eventName: convEvent.metaEventName || 'Lead',
        eventTime,
        eventId,
        fbc: adEvent.fbc || undefined,
        fbp: adEvent.fbp || undefined,
        // Solo un fbclid real sirve para construir fbc.
        clickId: adEvent.clickIdType === 'fbclid' ? adEvent.clickId || undefined : undefined,
        email,
        phone,
        ipAddress: adEvent.ipAddress || undefined,
        userAgent: adEvent.userAgent || undefined,
        value: convValue,
        currency: convEvent.currency,
      });
    }
    if (platform === 'google') {
      let accessToken = platformConfig.credentials.accessToken;
      if (platformConfig.credentials.expiresAt && new Date(platformConfig.credentials.expiresAt) < new Date()) {
        accessToken = await this.refreshGoogleToken(platformConfig) || accessToken;
      }
      return this.googleDispatcher.send({
        accessToken,
        developerToken: platformConfig.credentials.developerToken,
        customerId: platformConfig.credentials.customerId,
        eventName: convEvent.googleConversionAction || 'purchase',
        eventTime,
        eventId,
        // gbraid/wbraid no son gclid: enviarlos como gclid generaría una conversión inválida.
        gclid: adEvent.clickIdType === 'gclid' ? adEvent.clickId || undefined : undefined,
        email,
        phone,
        value: convValue,
        currency: convEvent.currency,
      });
    }
    if (platform === 'tiktok') {
      return this.tiktokDispatcher.send({
        pixelCode: platformConfig.credentials.pixelCode,
        accessToken: platformConfig.credentials.accessToken,
        eventName: convEvent.tiktokEventName || 'CompletePayment',
        eventTime,
        eventId,
        ttclid: adEvent.clickIdType === 'ttclid' ? adEvent.clickId || undefined : undefined,
        email,
        phone,
        ipAddress: adEvent.ipAddress || undefined,
        userAgent: adEvent.userAgent || undefined,
        value: convValue,
        currency: convEvent.currency,
      });
    }
    return { success: false, httpStatus: 400, responseBody: null, error: `Plataforma desconocida: ${platform}` };
  }

  /**
   * Anuncio Click-to-WhatsApp: se envía con el token del canal de WhatsApp que recibió la
   * conversación, al dataset de su WABA (se obtiene una vez y se guarda en el canal).
   */
  private async sendWhatsAppAd(
    data: ConversionDispatchJobData,
    convEvent: ConversionEvent,
    adEvent: AdEvent,
    value: number | undefined,
  ): Promise<SendResult> {
    let inboxId: string | null = adEvent.metadata?.inboxId ?? null;
    if (!inboxId && adEvent.conversationId) {
      inboxId = (await this.conversationRepo.findOne({ where: { id: adEvent.conversationId }, select: { id: true, inboxId: true } }))?.inboxId ?? null;
    }
    const inbox = inboxId ? await this.inboxRepo.findOneBy({ id: inboxId }) : null;
    if (!inbox?.wabaId || !inbox.accessToken) {
      return { success: false, httpStatus: 400, responseBody: null, error: 'El canal de WhatsApp del anuncio no tiene WABA o token' };
    }
    let datasetId: string | null = inbox.metadata?.metaDatasetId ?? null;
    if (!datasetId) {
      const ds = await this.metaDispatcher.getWhatsAppDatasetId(inbox.wabaId, inbox.accessToken);
      if (!ds.id) {
        return { success: false, httpStatus: 400, responseBody: null, error: `No se pudo obtener el dataset del WABA: ${ds.error}` };
      }
      datasetId = ds.id;
      await this.inboxRepo.update(inbox.id, { metadata: { ...(inbox.metadata || {}), metaDatasetId: datasetId } } as any);
    }
    return this.metaDispatcher.sendBusinessMessaging({
      datasetId,
      accessToken: inbox.accessToken,
      wabaId: inbox.wabaId,
      ctwaClid: adEvent.clickId!,
      eventName: convEvent.metaEventName || 'Lead',
      eventTime: data.eventTime,
      eventId: data.eventId,
      email: data.email,
      phone: data.phone,
      value,
      currency: convEvent.currency,
    });
  }

  private async refreshGoogleToken(platform: AdPlatform): Promise<string | null> {
    if (!platform.credentials?.refreshToken) return null;
    const clientId = process.env.GOOGLE_ADS_CLIENT_ID || '';
    const clientSecret = process.env.GOOGLE_ADS_CLIENT_SECRET || '';
    if (!clientId || !clientSecret) return null;

    try {
      const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          refresh_token: platform.credentials.refreshToken,
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'refresh_token',
        }),
      });
      const tokens = await response.json();
      if (!tokens.access_token) return null;

      await this.adPlatformRepo.update(platform.id, {
        credentials: {
          ...platform.credentials,
          accessToken: tokens.access_token,
          expiresAt: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
        },
      } as any);

      return tokens.access_token;
    } catch {
      return null;
    }
  }
}
