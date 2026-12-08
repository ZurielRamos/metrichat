import * as crypto from 'crypto';

/**
 * Firma de los webhooks de Meta: `X-Hub-Signature-256: sha256=<HMAC-SHA256(cuerpo crudo, App Secret)>`.
 * https://developers.facebook.com/docs/graph-api/webhooks/getting-started#validate-payloads
 */
export const META_SIGNATURE_HEADER = 'x-hub-signature-256';

/** Cabecera que marca un webhook reenviado por producción: quien lo recibe nunca lo reenvía. */
export const FORWARDED_HEADER = 'x-metrichat-forwarded';

export function signMetaPayload(
  appSecret: string,
  body: Buffer | string,
): string {
  return (
    'sha256=' +
    crypto.createHmac('sha256', appSecret).update(body).digest('hex')
  );
}

export function isValidMetaSignature(
  appSecret: string,
  body: Buffer | undefined,
  header: string | undefined,
): boolean {
  if (!appSecret || !body || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(signMetaPayload(appSecret, body));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * `enforce` (por defecto): se rechaza el webhook sin firma válida.
 * `log`: se acepta y solo se registra (para diagnosticar un App Secret mal configurado).
 */
export type SignatureMode = 'enforce' | 'log';

export function signatureMode(value: string | undefined): SignatureMode {
  return value?.trim().toLowerCase() === 'log' ? 'log' : 'enforce';
}
