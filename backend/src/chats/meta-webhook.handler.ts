import {
  FORWARDED_HEADER,
  META_SIGNATURE_HEADER,
  isValidMetaSignature,
  signatureMode,
} from './meta-webhook-signature';

export interface MetaWebhookDeps {
  getConfig: (key: string) => string | undefined;
  routeDevEntries: (body: any) => Promise<any | null>;
  processLocally: (body: any) => Promise<void>;
}

interface WebhookRequest {
  rawBody?: Buffer;
  header: (name: string) => string | undefined;
}

interface WebhookResponse {
  status: (code: number) => { send: (body: string) => unknown };
}

/**
 * POST /webhooks/meta:
 * 1. Valida la firma X-Hub-Signature-256 sobre el cuerpo crudo (rechaza con 401 en modo enforce).
 * 2. Responde 200 de inmediato (Meta reintenta si tarda).
 * 3. Reenvía a desarrollo las entradas de cuentas de desarrollo, salvo que el webhook ya venga
 *    reenviado (así no hay bucles), y procesa el resto aquí.
 */
export async function handleMetaWebhook(
  req: WebhookRequest,
  body: any,
  res: WebhookResponse,
  deps: MetaWebhookDeps,
): Promise<void> {
  const appSecret = deps.getConfig('META_APP_SECRET') || '';
  const valid = isValidMetaSignature(
    appSecret,
    req.rawBody,
    req.header(META_SIGNATURE_HEADER),
  );
  if (!valid) {
    if (!appSecret) {
      console.warn(
        '[Webhook] META_APP_SECRET no configurado: no se puede validar la firma de Meta',
      );
    } else if (
      signatureMode(deps.getConfig('META_WEBHOOK_SIGNATURE_MODE')) === 'enforce'
    ) {
      console.warn(
        '[Webhook] Firma de Meta ausente o inválida: webhook rechazado',
      );
      res.status(401).send('Invalid signature');
      return;
    } else {
      console.warn(
        '[Webhook] Firma de Meta ausente o inválida (modo log: se procesa igual)',
      );
    }
  }
  res.status(200).send('EVENT_RECEIVED');
  try {
    const alreadyForwarded = req.header(FORWARDED_HEADER) === '1';
    const local = alreadyForwarded ? body : await deps.routeDevEntries(body);
    if (local) await deps.processLocally(local);
  } catch (error) {
    console.error('[Webhook] Processing error:', error);
  }
}
