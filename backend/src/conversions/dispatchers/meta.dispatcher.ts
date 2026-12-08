import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';

export interface MetaSendParams {
  pixelId: string;
  accessToken: string;
  testEventCode?: string;
  eventName: string;
  eventTime: number;
  /** ID estable para que Meta deduplique reintentos (y el mismo evento enviado desde el pixel). */
  eventId?: string;
  fbc?: string;
  fbp?: string;
  clickId?: string;
  email?: string;
  phone?: string;
  ipAddress?: string;
  userAgent?: string;
  value?: number;
  currency?: string;
}

/** Conversión de una conversación iniciada desde un anuncio Click-to-WhatsApp. */
export interface MetaBusinessMessagingParams {
  datasetId: string;
  accessToken: string;
  wabaId: string;
  ctwaClid: string;
  eventName: string;
  eventTime: number;
  eventId?: string;
  email?: string;
  phone?: string;
  value?: number;
  currency?: string;
  testEventCode?: string;
}

export interface MetaSendResult {
  success: boolean;
  httpStatus: number;
  responseBody: Record<string, any> | null;
  error?: string;
}

@Injectable()
export class MetaDispatcher {
  private readonly logger = new Logger(MetaDispatcher.name);

  /**
   * Send a conversion event to Meta Conversions API (CAPI).
   * https://developers.facebook.com/docs/marketing-api/conversions-api
   */
  async send(params: MetaSendParams): Promise<MetaSendResult> {
    const url = `https://graph.facebook.com/v21.0/${params.pixelId}/events`;

    const userData: Record<string, any> = {};

    // Hashed PII (Meta requires SHA-256 lowercase)
    if (params.email) userData.em = [this.hash(params.email.toLowerCase().trim())];
    if (params.phone) userData.ph = [this.hash(this.normalizePhone(params.phone))];
    if (params.ipAddress) userData.client_ip_address = params.ipAddress;
    if (params.userAgent) userData.client_user_agent = params.userAgent;
    if (params.fbc) userData.fbc = params.fbc;
    if (params.fbp) userData.fbp = params.fbp;

    // Build _fbc from click_id if not present
    if (!userData.fbc && params.clickId) {
      userData.fbc = `fb.1.${params.eventTime * 1000}.${params.clickId}`;
    }

    const eventData: Record<string, any> = {
      event_name: params.eventName,
      event_time: params.eventTime,
      action_source: 'website',
      event_id: params.eventId || `${params.eventName}_${params.eventTime}_${Math.random().toString(36).slice(2, 10)}`,
      user_data: userData,
    };

    if (params.value !== undefined && params.value !== null) {
      eventData.custom_data = {
        value: params.value,
        currency: params.currency || 'COP',
      };
    }

    return this.post(params.pixelId, params.accessToken, eventData, params.testEventCode, params.eventName);
  }

  /**
   * Conversión de un anuncio Click-to-WhatsApp (Conversions API for Business Messaging).
   * Va al dataset del WABA con `action_source: business_messaging` y el `ctwa_clid` del anuncio;
   * así Meta la atribuye al anuncio exacto que abrió la conversación.
   * https://developers.facebook.com/docs/marketing-api/conversions-api/business-messaging
   */
  async sendBusinessMessaging(params: MetaBusinessMessagingParams): Promise<MetaSendResult> {
    const userData: Record<string, any> = {
      whatsapp_business_account_id: params.wabaId,
      ctwa_clid: params.ctwaClid,
    };
    if (params.email) userData.em = [this.hash(params.email.toLowerCase().trim())];
    if (params.phone) userData.ph = [this.hash(this.normalizePhone(params.phone))];
    const eventData: Record<string, any> = {
      event_name: params.eventName,
      event_time: params.eventTime,
      action_source: 'business_messaging',
      messaging_channel: 'whatsapp',
      user_data: userData,
    };
    if (params.eventId) eventData.event_id = params.eventId;
    if (params.value !== undefined && params.value !== null) {
      eventData.custom_data = { value: params.value, currency: params.currency || 'COP' };
    }
    return this.post(params.datasetId, params.accessToken, eventData, params.testEventCode, params.eventName);
  }

  /**
   * Dataset del WABA para la Conversions API. El POST devuelve el existente si ya hay uno, así
   * que sirve para obtenerlo o crearlo. Requiere el permiso whatsapp_business_manage_events.
   */
  async getWhatsAppDatasetId(wabaId: string, accessToken: string): Promise<{ id: string | null; error?: string }> {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(wabaId)}/dataset`,
        { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } },
      );
      const body: any = await res.json().catch(() => null);
      const id = body?.id ?? body?.dataset_id ?? body?.data?.[0]?.id ?? null;
      if (res.ok && id) return { id: String(id) };
      return { id: null, error: body?.error?.message || `HTTP ${res.status}` };
    } catch (error) {
      return { id: null, error: String(error) };
    }
  }

  private async post(
    datasetId: string,
    accessToken: string,
    eventData: Record<string, any>,
    testEventCode: string | undefined,
    eventName: string,
  ): Promise<MetaSendResult> {
    const url = `https://graph.facebook.com/v21.0/${datasetId}/events`;
    const params = { accessToken, testEventCode, eventName, pixelId: datasetId };
    const body: Record<string, any> = {
      data: [eventData],
    };

    if (params.testEventCode) {
      body.test_event_code = params.testEventCode;
    }

    try {
      const response = await fetch(`${url}?access_token=${params.accessToken}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const responseBody = await response.json();

      if (response.ok) {
        this.logger.log(`[Meta CAPI] Event ${params.eventName} sent successfully to pixel ${params.pixelId}`);
        return {
          success: true,
          httpStatus: response.status,
          responseBody,
        };
      } else {
        const errorMsg = responseBody?.error?.message || 'Unknown error';
        this.logger.warn(`[Meta CAPI] Failed to send event: ${errorMsg}`);
        return {
          success: false,
          httpStatus: response.status,
          responseBody,
          error: errorMsg,
        };
      }
    } catch (error) {
      this.logger.error(`[Meta CAPI] Network error:`, error);
      return {
        success: false,
        httpStatus: 0,
        responseBody: null,
        error: String(error),
      };
    }
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private normalizePhone(phone: string): string {
    // Remove all non-numeric, keep country code
    return phone.replace(/[^0-9]/g, '');
  }
}
