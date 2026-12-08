import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Inbox } from './inbox.entity';
import {
  FORWARDED_HEADER,
  META_SIGNATURE_HEADER,
  signMetaPayload,
} from './meta-webhook-signature';

const FORWARD_TIMEOUT_MS = 5000;

/** Fila mínima para decidir a qué cuenta pertenece un evento. */
interface InboxRow {
  phone_number_id: string | null;
  waba_id: string | null;
  page_id: string | null;
  ig_account_id: string | null;
  is_dev: boolean;
}

/** Identificadores de canal que trae una entrada del webhook. */
interface EntryIds {
  phoneNumberIds: string[];
  wabaIds: string[];
  pageIds: string[];
}

/**
 * Reenvía al entorno de desarrollo los eventos de Meta de las cuentas marcadas como desarrollo
 * (`tenants.is_dev`) y deja el resto para procesarlo aquí.
 *
 * - Se decide por entrada (`entry[]`): en un mismo envío puede haber cuentas de desarrollo y reales.
 * - WhatsApp se identifica por `phone_number_id`; los eventos de cuenta (account_update, plantillas,
 *   calidad) no lo traen y se identifican por el WABA (`entry.id`). Messenger e Instagram por la
 *   página o la cuenta de Instagram (`entry.id`, destinatario o `metadata.instagramAccountId`).
 * - El reenvío lleva la cabecera `x-metrichat-forwarded` (quien lo recibe no lo vuelve a reenviar,
 *   así no hay bucles) y se firma con el App Secret para que desarrollo pueda validarlo.
 * - Solo cuenta como reenviado con una respuesta 2xx. Si desarrollo no responde, el evento se
 *   procesa aquí para no perderlo (Meta ya recibió el 200 y no reintentará).
 */
@Injectable()
export class WebhookForwarderService {
  private readonly logger = new Logger(WebhookForwarderService.name);
  private readonly devForwardUrl: string | undefined;
  private readonly appSecret: string;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Inbox)
    private readonly inboxRepo: Repository<Inbox>,
  ) {
    this.devForwardUrl =
      this.configService
        .get<string>('DEV_WEBHOOK_FORWARD_URL')
        ?.replace(/\/+$/, '') || undefined;
    this.appSecret = this.configService.get<string>('META_APP_SECRET') || '';
    if (this.devForwardUrl) {
      this.logger.log(
        `Reenvío de webhooks de cuentas de desarrollo → ${this.devForwardUrl}`,
      );
    }
  }

  /**
   * Reenvía las entradas de cuentas de desarrollo y devuelve el cuerpo con las que se procesan aquí
   * (null si no queda ninguna).
   */
  async routeDevEntries(body: any): Promise<any | null> {
    const entries: any[] = Array.isArray(body?.entry) ? body.entry : [];
    if (!this.devForwardUrl || entries.length === 0) return body;

    const idsPerEntry = entries.map((e) => this.entryIds(body?.object, e));
    const rows = await this.loadInboxes(idsPerEntry);
    const devEntries: any[] = [];
    const localEntries: any[] = [];
    entries.forEach((entry, i) =>
      (this.isDevEntry(idsPerEntry[i], rows) ? devEntries : localEntries).push(
        entry,
      ),
    );
    if (devEntries.length === 0) return body;

    const forwarded = await this.forward({ ...body, entry: devEntries });
    if (!forwarded) return body; // desarrollo caído: se procesa todo aquí
    return localEntries.length > 0 ? { ...body, entry: localEntries } : null;
  }

  /** Identificadores de canal de una entrada, según el tipo de objeto del webhook. */
  private entryIds(object: string | undefined, entry: any): EntryIds {
    const ids: EntryIds = { phoneNumberIds: [], wabaIds: [], pageIds: [] };
    const changes: any[] = Array.isArray(entry?.changes) ? entry.changes : [];
    if (object === 'whatsapp_business_account') {
      for (const c of changes) {
        const phoneId = c?.value?.metadata?.phone_number_id;
        if (phoneId) ids.phoneNumberIds.push(String(phoneId));
      }
      // Eventos de cuenta sin número: el WABA es entry.id.
      if (ids.phoneNumberIds.length === 0 && entry?.id)
        ids.wabaIds.push(String(entry.id));
      return ids;
    }
    // page / instagram (o sin `object`): página o cuenta de Instagram.
    if (entry?.id) ids.pageIds.push(String(entry.id));
    for (const ev of Array.isArray(entry?.messaging) ? entry.messaging : []) {
      if (ev?.recipient?.id) ids.pageIds.push(String(ev.recipient.id));
    }
    for (const c of changes) {
      if (c?.value?.recipient?.id)
        ids.pageIds.push(String(c.value.recipient.id));
      const phoneId = c?.value?.metadata?.phone_number_id;
      if (phoneId) ids.phoneNumberIds.push(String(phoneId));
    }
    return ids;
  }

  private async loadInboxes(all: EntryIds[]): Promise<InboxRow[]> {
    const phones = [...new Set(all.flatMap((i) => i.phoneNumberIds))];
    const wabas = [...new Set(all.flatMap((i) => i.wabaIds))];
    const pages = [...new Set(all.flatMap((i) => i.pageIds))];
    if (phones.length + wabas.length + pages.length === 0) return [];
    return this.inboxRepo.query(
      `SELECT i.phone_number_id, i.waba_id, i.page_id, i.metadata->>'instagramAccountId' AS ig_account_id, t.is_dev
         FROM inboxes i JOIN tenants t ON t.id = i.tenant_id
        WHERE i.deleted_at IS NULL
          AND (i.phone_number_id = ANY($1) OR i.waba_id = ANY($2)
               OR i.page_id = ANY($3) OR i.metadata->>'instagramAccountId' = ANY($3))`,
      [phones, wabas, pages],
    );
  }

  /**
   * Una entrada es de desarrollo si su canal pertenece a una cuenta de desarrollo. Para eventos de
   * WABA, solo si todos los canales con ese WABA son de desarrollo (ante la duda, se procesa aquí).
   */
  private isDevEntry(ids: EntryIds, rows: InboxRow[]): boolean {
    if (ids.phoneNumberIds.length > 0) {
      return rows.some(
        (r) =>
          r.is_dev &&
          r.phone_number_id &&
          ids.phoneNumberIds.includes(r.phone_number_id),
      );
    }
    if (ids.wabaIds.length > 0) {
      const matches = rows.filter(
        (r) => r.waba_id && ids.wabaIds.includes(r.waba_id),
      );
      return matches.length > 0 && matches.every((r) => r.is_dev);
    }
    return rows.some(
      (r) =>
        r.is_dev &&
        ((r.page_id && ids.pageIds.includes(r.page_id)) ||
          (r.ig_account_id && ids.pageIds.includes(r.ig_account_id))),
    );
  }

  private async forward(body: any): Promise<boolean> {
    const url = `${this.devForwardUrl}/webhooks/meta`;
    const payload = JSON.stringify(body);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      [FORWARDED_HEADER]: '1',
    };
    if (this.appSecret)
      headers[META_SIGNATURE_HEADER] = signMetaPayload(this.appSecret, payload);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: payload,
        signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
      });
      if (!res.ok) {
        this.logger.error(
          `Desarrollo respondió ${res.status} al reenvío (${url}); se procesa aquí`,
        );
        return false;
      }
      this.logger.log(
        `Reenviadas ${body.entry.length} entrada(s) de desarrollo a ${url}`,
      );
      return true;
    } catch (error: any) {
      this.logger.error(
        `No se pudo reenviar a desarrollo (${url}): ${error?.message || error}; se procesa aquí`,
      );
      return false;
    }
  }
}
