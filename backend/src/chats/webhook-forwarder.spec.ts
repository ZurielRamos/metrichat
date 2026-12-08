import { WebhookForwarderService } from './webhook-forwarder.service';
import { handleMetaWebhook } from './meta-webhook.handler';
import {
  FORWARDED_HEADER,
  META_SIGNATURE_HEADER,
  isValidMetaSignature,
  signMetaPayload,
  signatureMode,
} from './meta-webhook-signature';

const SECRET = 'app-secret';
const DEV_URL = 'https://dev.example.com';

/** Canales conocidos: número y WABA de desarrollo, número y WABA reales, página e IG de desarrollo. */
const INBOXES = [
  {
    phone_number_id: 'PH-DEV',
    waba_id: 'WABA-DEV',
    page_id: null,
    ig_account_id: null,
    is_dev: true,
  },
  {
    phone_number_id: 'PH-PROD',
    waba_id: 'WABA-PROD',
    page_id: null,
    ig_account_id: null,
    is_dev: false,
  },
  {
    phone_number_id: 'PH-MIX-DEV',
    waba_id: 'WABA-MIX',
    page_id: null,
    ig_account_id: null,
    is_dev: true,
  },
  {
    phone_number_id: 'PH-MIX-PROD',
    waba_id: 'WABA-MIX',
    page_id: null,
    ig_account_id: null,
    is_dev: false,
  },
  {
    phone_number_id: null,
    waba_id: null,
    page_id: 'PAGE-DEV',
    ig_account_id: 'IG-DEV',
    is_dev: true,
  },
];

function makeForwarder(
  config: Record<string, string | undefined> = {
    DEV_WEBHOOK_FORWARD_URL: DEV_URL,
    META_APP_SECRET: SECRET,
  },
) {
  const query = jest.fn(
    async (_sql: string, [phones, wabas, pages]: string[][]) =>
      INBOXES.filter(
        (r) =>
          (r.phone_number_id && phones.includes(r.phone_number_id)) ||
          (r.waba_id && wabas.includes(r.waba_id)) ||
          (r.page_id && pages.includes(r.page_id)) ||
          (r.ig_account_id && pages.includes(r.ig_account_id)),
      ),
  );
  const svc = new WebhookForwarderService(
    { get: (k: string) => config[k] } as any,
    { query } as any,
  );
  return { svc, query };
}

const waMessage = (phoneId: string) => ({
  id: 'WABA',
  changes: [
    {
      field: 'messages',
      value: {
        metadata: { phone_number_id: phoneId },
        messages: [{ id: `m-${phoneId}` }],
      },
    },
  ],
});
const waAccount = (wabaId: string) => ({
  id: wabaId,
  changes: [{ field: 'account_update', value: { event: 'PARTNER_REMOVED' } }],
});
const wa = (...entry: any[]) => ({
  object: 'whatsapp_business_account',
  entry,
});

describe('WebhookForwarderService', () => {
  let fetchMock: jest.Mock;
  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    (global as any).fetch = fetchMock;
  });

  it('sin URL de desarrollo no consulta ni reenvía', async () => {
    const { svc, query } = makeForwarder({ META_APP_SECRET: SECRET });
    const body = wa(waMessage('PH-DEV'));
    expect(await svc.routeDevEntries(body)).toBe(body);
    expect(query).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cuenta real: se procesa aquí', async () => {
    const { svc } = makeForwarder();
    const body = wa(waMessage('PH-PROD'));
    expect(await svc.routeDevEntries(body)).toBe(body);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('cuenta de desarrollo: se reenvía firmado y marcado, y no se procesa aquí', async () => {
    const { svc } = makeForwarder();
    const body = wa(waMessage('PH-DEV'));
    expect(await svc.routeDevEntries(body)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${DEV_URL}/webhooks/meta`);
    expect(init.headers[FORWARDED_HEADER]).toBe('1');
    expect(
      isValidMetaSignature(
        SECRET,
        Buffer.from(init.body),
        init.headers[META_SIGNATURE_HEADER],
      ),
    ).toBe(true);
    expect(JSON.parse(init.body)).toEqual(body);
    expect(init.signal).toBeDefined();
  });

  it('envío mixto: solo las entradas de desarrollo se reenvían; las reales se procesan aquí', async () => {
    const { svc } = makeForwarder();
    const dev = waMessage('PH-DEV');
    const prod = waMessage('PH-PROD');
    const local = await svc.routeDevEntries(wa(dev, prod));
    expect(local).toEqual(wa(prod));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(wa(dev));
  });

  it('desarrollo responde con error (p. ej. túnel caído): no se pierde, se procesa todo aquí', async () => {
    const { svc } = makeForwarder();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 530 });
    const body = wa(waMessage('PH-DEV'), waMessage('PH-PROD'));
    expect(await svc.routeDevEntries(body)).toBe(body);
  });

  it('desarrollo no responde a tiempo o hay error de red: se procesa aquí', async () => {
    const { svc } = makeForwarder();
    fetchMock.mockRejectedValueOnce(
      new Error('The operation was aborted due to timeout'),
    );
    const body = wa(waMessage('PH-DEV'));
    expect(await svc.routeDevEntries(body)).toBe(body);
  });

  it('eventos de cuenta sin número se identifican por el WABA', async () => {
    const { svc } = makeForwarder();
    expect(await svc.routeDevEntries(wa(waAccount('WABA-DEV')))).toBeNull();
    const prod = wa(waAccount('WABA-PROD'));
    expect(await svc.routeDevEntries(prod)).toBe(prod);
  });

  it('WABA compartido entre una cuenta real y una de desarrollo: ante la duda se procesa aquí', async () => {
    const { svc } = makeForwarder();
    const body = wa(waAccount('WABA-MIX'));
    expect(await svc.routeDevEntries(body)).toBe(body);
    expect(fetchMock).not.toHaveBeenCalled();
    // Con número, el WABA compartido no importa: decide el número.
    expect(await svc.routeDevEntries(wa(waMessage('PH-MIX-DEV')))).toBeNull();
  });

  it('Messenger e Instagram: por página, cuenta de Instagram o destinatario', async () => {
    const { svc } = makeForwarder();
    expect(
      await svc.routeDevEntries({
        object: 'page',
        entry: [{ id: 'PAGE-DEV', messaging: [{ message: {} }] }],
      }),
    ).toBeNull();
    expect(
      await svc.routeDevEntries({
        object: 'instagram',
        entry: [{ id: 'IG-DEV', messaging: [{ message: {} }] }],
      }),
    ).toBeNull();
    expect(
      await svc.routeDevEntries({
        object: 'instagram',
        entry: [
          {
            id: 'otro',
            changes: [
              {
                field: 'messages',
                value: {
                  sender: { id: 's' },
                  recipient: { id: 'IG-DEV' },
                  message: {},
                },
              },
            ],
          },
        ],
      }),
    ).toBeNull();
    const unknown = {
      object: 'page',
      entry: [{ id: 'PAGE-X', messaging: [{ message: {} }] }],
    };
    expect(await svc.routeDevEntries(unknown)).toBe(unknown);
  });

  it('URL con barra final no duplica la barra', async () => {
    const { svc } = makeForwarder({
      DEV_WEBHOOK_FORWARD_URL: `${DEV_URL}/`,
      META_APP_SECRET: SECRET,
    });
    await svc.routeDevEntries(wa(waMessage('PH-DEV')));
    expect(fetchMock.mock.calls[0][0]).toBe(`${DEV_URL}/webhooks/meta`);
  });
});

describe('Firma de Meta', () => {
  it('valida la firma sobre el cuerpo crudo y rechaza alteraciones', () => {
    const raw = Buffer.from('{"a":1}');
    const sig = signMetaPayload(SECRET, raw);
    expect(isValidMetaSignature(SECRET, raw, sig)).toBe(true);
    expect(isValidMetaSignature(SECRET, Buffer.from('{"a":2}'), sig)).toBe(
      false,
    );
    expect(isValidMetaSignature('otro', raw, sig)).toBe(false);
    expect(isValidMetaSignature(SECRET, raw, undefined)).toBe(false);
    expect(isValidMetaSignature(SECRET, undefined, sig)).toBe(false);
    expect(isValidMetaSignature(SECRET, raw, 'sha256=corta')).toBe(false);
  });

  it('modo por defecto: enforce; "log" solo si se pide', () => {
    expect(signatureMode(undefined)).toBe('enforce');
    expect(signatureMode('LOG')).toBe('log');
    expect(signatureMode('cualquier')).toBe('enforce');
  });
});

describe('POST /webhooks/meta (handleMetaWebhook)', () => {
  const body = wa(waMessage('PH-DEV'));
  const raw = Buffer.from(JSON.stringify(body));

  function setup(config: Record<string, string> = { META_APP_SECRET: SECRET }) {
    const deps = {
      getConfig: (k: string) => config[k],
      routeDevEntries: jest.fn().mockResolvedValue(null),
      processLocally: jest.fn().mockResolvedValue(undefined),
    };
    const send = jest.fn();
    const res = { status: jest.fn().mockReturnValue({ send }) };
    const req = (headers: Record<string, string>) => ({
      rawBody: raw,
      header: (h: string) => headers[h.toLowerCase()],
    });
    return { deps, res, req };
  }

  it('rechaza con 401 sin firma válida y no procesa', async () => {
    const { deps, res, req } = setup();
    await handleMetaWebhook(
      req({ [META_SIGNATURE_HEADER]: 'sha256=mala' }),
      body,
      res,
      deps,
    );
    expect(res.status).toHaveBeenCalledWith(401);
    expect(deps.processLocally).not.toHaveBeenCalled();
    expect(deps.routeDevEntries).not.toHaveBeenCalled();
  });

  it('modo log: acepta sin firma válida', async () => {
    const { deps, res, req } = setup({
      META_APP_SECRET: SECRET,
      META_WEBHOOK_SIGNATURE_MODE: 'log',
    });
    await handleMetaWebhook(req({}), body, res, deps);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(deps.routeDevEntries).toHaveBeenCalled();
  });

  it('firma válida: responde 200 y procesa lo que no se reenvió', async () => {
    const { deps, res, req } = setup();
    deps.routeDevEntries.mockResolvedValueOnce(wa(waMessage('PH-PROD')));
    await handleMetaWebhook(
      req({ [META_SIGNATURE_HEADER]: signMetaPayload(SECRET, raw) }),
      body,
      res,
      deps,
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(deps.processLocally).toHaveBeenCalledWith(wa(waMessage('PH-PROD')));
  });

  it('todo reenviado: no se procesa nada aquí', async () => {
    const { deps, res, req } = setup();
    await handleMetaWebhook(
      req({ [META_SIGNATURE_HEADER]: signMetaPayload(SECRET, raw) }),
      body,
      res,
      deps,
    );
    expect(deps.processLocally).not.toHaveBeenCalled();
  });

  it('webhook ya reenviado: se procesa aquí y nunca se vuelve a reenviar (sin bucles)', async () => {
    const { deps, res, req } = setup();
    await handleMetaWebhook(
      req({
        [META_SIGNATURE_HEADER]: signMetaPayload(SECRET, raw),
        [FORWARDED_HEADER]: '1',
      }),
      body,
      res,
      deps,
    );
    expect(deps.routeDevEntries).not.toHaveBeenCalled();
    expect(deps.processLocally).toHaveBeenCalledWith(body);
  });
});
