import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PAID_PLATFORMS } from './conversions.service';

/**
 * Resultados por campaña de anuncios: toques (clics o conversaciones iniciadas desde un anuncio),
 * contactos, conversaciones y las conversiones atribuidas a esos toques (`contact_events.ad_event_id`).
 *
 * La campaña se identifica por su ID real si se conoce; si no, por utm_campaign y, en último
 * término, por el ID del anuncio. Los toques de pago sin ninguno de esos datos quedan en
 * «Sin campaña» de su plataforma, para que los totales cuadren.
 *
 * Fechas: los toques cuentan por la fecha del toque y las conversiones por la fecha de la
 * conversión, cada una dentro del rango pedido.
 */
const CAMPAIGN_KEY_SQL = `COALESCE(ae.campaign_id, 'utm:' || lower(ae.utm_campaign), 'ad:' || ae.ad_id, 'none')`;

export interface CampaignQuery {
  tenantId: string;
  from?: string;
  to?: string;
  platform?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseRange(from?: string, to?: string): { from: Date; to: Date } {
  const end = to ? new Date(to) : new Date();
  const start = from ? new Date(from) : new Date(end.getTime() - 30 * DAY_MS);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new BadRequestException('Rango de fechas inválido');
  }
  if (start >= end)
    throw new BadRequestException(
      'La fecha inicial debe ser anterior a la final',
    );
  return { from: start, to: end };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El guard de cuenta deja pasar peticiones sin tenantId: aquí es obligatorio. */
function requireTenant(tenantId: string) {
  if (!tenantId || !UUID_RE.test(tenantId))
    throw new BadRequestException('Falta la cuenta (tenantId)');
}

function platformsFor(platform?: string): string[] {
  if (!platform) return PAID_PLATFORMS;
  if (!PAID_PLATFORMS.includes(platform))
    throw new BadRequestException('Plataforma desconocida');
  return [platform];
}

/** Ingresos agregados por moneda: { COP: 120000, USD: 30 }. */
const revenueByCurrency = (alias: string) =>
  `COALESCE((SELECT jsonb_object_agg(cur, total) FROM (
     SELECT ${alias}.currency AS cur, SUM(${alias}.value) AS total FROM conv ${alias}
     WHERE ${alias}.value IS NOT NULL AND ${alias}.platform = t.platform AND ${alias}.ckey = t.ckey
     GROUP BY ${alias}.currency) r), '{}'::jsonb)`;

@Injectable()
export class AdCampaignsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Lista de campañas con sus totales en el rango. */
  async list(q: CampaignQuery) {
    requireTenant(q.tenantId);
    const { from, to } = parseRange(q.from, q.to);
    const rows = await this.ds.query(
      `WITH touches AS (
         SELECT ae.*, ${CAMPAIGN_KEY_SQL} AS ckey FROM ad_events ae
          WHERE ae.tenant_id = $1 AND ae.platform = ANY($4)
       ),
       conv AS (
         SELECT ce.id, ce.record_id, ce.value, ce.currency, t.platform, t.ckey
           FROM contact_events ce JOIN touches t ON t.id = ce.ad_event_id
          WHERE ce.tenant_id = $1 AND ce.created_at >= $2 AND ce.created_at < $3
       ),
       t AS (
         SELECT platform, ckey,
                MAX(campaign_id) AS campaign_id,
                MAX(campaign_name) AS campaign_name,
                MAX(utm_campaign) AS utm_campaign,
                COUNT(*) FILTER (WHERE created_at >= $2 AND created_at < $3) AS touches,
                COUNT(DISTINCT record_id) FILTER (WHERE created_at >= $2 AND created_at < $3) AS contacts,
                COUNT(DISTINCT conversation_id) FILTER (WHERE created_at >= $2 AND created_at < $3) AS conversations,
                COUNT(DISTINCT ad_id) AS ads,
                MIN(created_at) AS first_seen_at,
                MAX(created_at) AS last_seen_at
           FROM touches GROUP BY platform, ckey
       )
       SELECT t.*,
              (SELECT COUNT(*) FROM conv c WHERE c.platform = t.platform AND c.ckey = t.ckey) AS conversions,
              (SELECT COUNT(DISTINCT c.record_id) FROM conv c WHERE c.platform = t.platform AND c.ckey = t.ckey) AS converted_contacts,
              ${revenueByCurrency('c2')} AS revenue
         FROM t
        WHERE t.touches > 0 OR EXISTS (SELECT 1 FROM conv c WHERE c.platform = t.platform AND c.ckey = t.ckey)
        ORDER BY conversions DESC, touches DESC`,
      [q.tenantId, from, to, platformsFor(q.platform)],
    );
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      data: rows.map((r: any) => this.mapSummary(r)),
    };
  }

  /** Detalle de una campaña: resumen, anuncios, agentes, tipos de conversión, serie diaria y listas. */
  async detail(q: CampaignQuery & { key: string }) {
    requireTenant(q.tenantId);
    if (!q.platform) throw new BadRequestException('Falta la plataforma');
    if (!q.key) throw new BadRequestException('Falta la campaña');
    const { from, to } = parseRange(q.from, q.to);
    const params = [q.tenantId, from, to, q.platform, q.key];
    const base = `
      WITH touches AS (
        SELECT ae.* FROM ad_events ae
         WHERE ae.tenant_id = $1 AND ae.platform = $4 AND ${CAMPAIGN_KEY_SQL} = $5
      ),
      conv AS (
        SELECT ce.*, t.ad_id AS touch_ad_id FROM contact_events ce JOIN touches t ON t.id = ce.ad_event_id
         WHERE ce.tenant_id = $1 AND ce.created_at >= $2 AND ce.created_at < $3
      )`;
    const inRange = (alias?: string) => {
      const col = alias ? `${alias}.created_at` : 'created_at';
      return `${col} >= $2 AND ${col} < $3`;
    };

    const [summary] = await this.ds.query(
      `${base}
       SELECT $4::text AS platform, $5::text AS ckey,
              (SELECT MAX(campaign_id) FROM touches) AS campaign_id,
              (SELECT MAX(campaign_name) FROM touches) AS campaign_name,
              (SELECT MAX(utm_campaign) FROM touches) AS utm_campaign,
              (SELECT COUNT(*) FROM touches WHERE ${inRange()}) AS touches,
              (SELECT COUNT(DISTINCT record_id) FROM touches WHERE ${inRange()}) AS contacts,
              (SELECT COUNT(DISTINCT conversation_id) FROM touches WHERE ${inRange()}) AS conversations,
              (SELECT COUNT(DISTINCT ad_id) FROM touches) AS ads,
              (SELECT MIN(created_at) FROM touches) AS first_seen_at,
              (SELECT MAX(created_at) FROM touches) AS last_seen_at,
              (SELECT COUNT(*) FROM conv) AS conversions,
              (SELECT COUNT(DISTINCT record_id) FROM conv) AS converted_contacts,
              COALESCE((SELECT jsonb_object_agg(currency, total) FROM (
                 SELECT currency, SUM(value) AS total FROM conv WHERE value IS NOT NULL GROUP BY currency) r), '{}'::jsonb) AS revenue`,
      params,
    );

    const [ads, agents, types, daily, conversions, contacts] =
      await Promise.all([
        this.ds.query(
          `${base}
         SELECT t.ad_id, MAX(t.ad_name) AS ad_name, MAX(t.adset_id) AS adset_id, MAX(t.adset_name) AS adset_name,
                MAX(t.metadata->>'headline') AS headline, MAX(t.metadata->>'body') AS body,
                MAX(t.metadata->>'mediaUrl') AS media_url, MAX(t.metadata->>'sourceUrl') AS source_url,
                COUNT(*) FILTER (WHERE ${inRange('t')}) AS touches,
                COUNT(DISTINCT t.record_id) FILTER (WHERE ${inRange('t')}) AS contacts,
                (SELECT COUNT(*) FROM conv c WHERE c.touch_ad_id IS NOT DISTINCT FROM t.ad_id) AS conversions,
                COALESCE((SELECT jsonb_object_agg(currency, total) FROM (
                   SELECT c.currency, SUM(c.value) AS total FROM conv c
                    WHERE c.touch_ad_id IS NOT DISTINCT FROM t.ad_id AND c.value IS NOT NULL GROUP BY c.currency) r), '{}'::jsonb) AS revenue
           FROM touches t GROUP BY t.ad_id ORDER BY conversions DESC, touches DESC`,
          params,
        ),
        this.ds.query(
          `${base}
         SELECT c.agent_id, u.name AS agent_name, SUM(c.n) AS conversions,
                COALESCE(jsonb_object_agg(c.currency, c.total) FILTER (WHERE c.total IS NOT NULL), '{}'::jsonb) AS revenue
           FROM (SELECT agent_id, currency, COUNT(*) AS n, SUM(value) AS total FROM conv GROUP BY agent_id, currency) c
           LEFT JOIN users u ON u.id = c.agent_id
          GROUP BY c.agent_id, u.name ORDER BY conversions DESC`,
          params,
        ),
        this.ds.query(
          `${base}
         SELECT type, name, COUNT(*) AS conversions FROM conv GROUP BY type, name ORDER BY conversions DESC`,
          params,
        ),
        this.ds.query(
          `${base}
         SELECT d::date AS day,
                (SELECT COUNT(*) FROM touches t WHERE t.created_at >= d AND t.created_at < d + interval '1 day') AS touches,
                (SELECT COUNT(*) FROM conv c WHERE c.created_at >= d AND c.created_at < d + interval '1 day') AS conversions
           FROM generate_series(date_trunc('day', $2::timestamptz), $3::timestamptz, interval '1 day') d
          ORDER BY d`,
          params,
        ),
        this.ds.query(
          `${base}
         SELECT c.id, c.type, c.name, c.value, c.currency, c.created_at, c.record_id, c.conversation_id,
                c.agent_id, u.name AS agent_name, c.touch_ad_id AS ad_id,
                COALESCE(NULLIF(TRIM(CONCAT(k.first_name, ' ', k.last_name)), ''), NULLIF(TRIM(CONCAT(k.country_code, ' ', k.phone)), '')) AS contact_name,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('platform', l.platform, 'status', l.status,
                            'skipReason', l.skip_reason, 'error', l.error_message) ORDER BY l.created_at)
                            FROM conversion_logs l WHERE l.contact_event_id = c.id), '[]'::jsonb) AS dispatches
           FROM conv c
           LEFT JOIN clients k ON k.id = c.record_id
           LEFT JOIN users u ON u.id = c.agent_id
          ORDER BY c.created_at DESC LIMIT 100`,
          params,
        ),
        this.ds.query(
          `${base}
         SELECT t.record_id,
                COALESCE(NULLIF(TRIM(CONCAT(k.first_name, ' ', k.last_name)), ''), NULLIF(TRIM(CONCAT(k.country_code, ' ', k.phone)), '')) AS contact_name,
                NULLIF(TRIM(CONCAT(k.country_code, ' ', k.phone)), '') AS phone, k.status, MIN(t.created_at) AS first_touch_at, MAX(t.created_at) AS last_touch_at,
                MAX(t.conversation_id::text) AS conversation_id,
                (SELECT COUNT(*) FROM conv c WHERE c.record_id = t.record_id) AS conversions
           FROM touches t
           JOIN clients k ON k.id = t.record_id
          WHERE ${inRange('t')}
          GROUP BY t.record_id, k.first_name, k.last_name, k.country_code, k.phone, k.status
          ORDER BY last_touch_at DESC LIMIT 100`,
          params,
        ),
      ]);

    const num = (v: any) => (v == null ? 0 : Number(v));
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      summary: this.mapSummary(summary),
      ads: ads.map((a: any) => ({
        adId: a.ad_id,
        adName: a.ad_name,
        adsetId: a.adset_id,
        adsetName: a.adset_name,
        headline: a.headline,
        body: a.body,
        mediaUrl: a.media_url,
        sourceUrl: a.source_url,
        touches: num(a.touches),
        contacts: num(a.contacts),
        conversions: num(a.conversions),
        revenue: a.revenue,
      })),
      agents: agents.map((a: any) => ({
        agentId: a.agent_id,
        agentName: a.agent_name,
        conversions: num(a.conversions),
        revenue: a.revenue,
      })),
      conversionTypes: types.map((t: any) => ({
        type: t.type,
        name: t.name,
        conversions: num(t.conversions),
      })),
      daily: daily.map((d: any) => ({
        day: d.day,
        touches: num(d.touches),
        conversions: num(d.conversions),
      })),
      conversions: conversions.map((c: any) => ({
        id: c.id,
        type: c.type,
        name: c.name,
        value: c.value != null ? Number(c.value) : null,
        currency: c.currency,
        createdAt: c.created_at,
        recordId: c.record_id,
        contactName: c.contact_name,
        conversationId: c.conversation_id,
        agentId: c.agent_id,
        agentName: c.agent_name,
        adId: c.ad_id,
        dispatches: c.dispatches,
      })),
      contacts: contacts.map((k: any) => ({
        recordId: k.record_id,
        contactName: k.contact_name,
        phone: k.phone,
        status: k.status,
        firstTouchAt: k.first_touch_at,
        lastTouchAt: k.last_touch_at,
        conversationId: k.conversation_id,
        conversions: num(k.conversions),
      })),
    };
  }

  private mapSummary(r: any) {
    const num = (v: any) => (v == null ? 0 : Number(v));
    const key: string = r.ckey;
    return {
      platform: r.platform,
      key,
      campaignId: r.campaign_id,
      // Nombre visible: el real, el utm_campaign, el ID del anuncio o «Sin campaña».
      name:
        r.campaign_name ||
        r.utm_campaign ||
        (key.startsWith('ad:')
          ? `Anuncio ${key.slice(3)}`
          : key === 'none'
            ? 'Sin campaña identificada'
            : r.campaign_id),
      identifiedBy:
        key === 'none'
          ? 'none'
          : key.startsWith('utm:')
            ? 'utm_campaign'
            : key.startsWith('ad:')
              ? 'ad_id'
              : 'campaign_id',
      touches: num(r.touches),
      contacts: num(r.contacts),
      conversations: num(r.conversations),
      ads: num(r.ads),
      conversions: num(r.conversions),
      convertedContacts: num(r.converted_contacts),
      conversionRate:
        num(r.contacts) > 0
          ? num(r.converted_contacts) / num(r.contacts)
          : null,
      revenue: r.revenue || {},
      firstSeenAt: r.first_seen_at,
      lastSeenAt: r.last_seen_at,
    };
  }
}
