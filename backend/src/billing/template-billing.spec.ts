jest.mock('../media/media-storage.service', () => ({
  MediaStorageService: class {},
}));
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BillingService } from './billing.service';
import { fetchTemplateCategory, normalizeTemplateCategory, templateCreditAction } from './template-billing';
import { ChatsService } from '../chats/chats.service';
import { CampaignsService } from '../campaigns/campaigns.service';
import { FlowSenderService } from '../whatsapp-flows/flow-sender.service';
import { ApiWhatsappAuthController } from '../chats/api-whatsapp-auth.controller';

const realFetch = global.fetch;
afterEach(() => {
  global.fetch = realFetch;
  jest.restoreAllMocks();
});

/** fetch falso: responde según la URL (GET de plantillas o POST de mensajes). */
function mockFetch(handlers: { templates?: any; send?: any | (() => never) }) {
  const fn = jest.fn(async (url: string, init?: any) => {
    const isSend = String(url).endsWith('/messages') && init?.method === 'POST';
    const body = isSend ? handlers.send : handlers.templates;
    if (typeof body === 'function') return body();
    return { ok: !body?.error, json: async () => body ?? {} } as any;
  });
  global.fetch = fn as any;
  return fn;
}

const billingStub = (cost: number | null) => ({
  chargeTemplate: jest.fn(async () => cost ?? 0),
  refundTemplate: jest.fn(async () => undefined),
});

describe('templateCreditAction', () => {
  it('mapea cada categoría de Meta a su acción de credit_costs', () => {
    expect(templateCreditAction('MARKETING')).toBe('whatsapp_marketing');
    expect(templateCreditAction('utility')).toBe('whatsapp_utility');
    expect(templateCreditAction('Authentication')).toBe('whatsapp_authentication');
  });
  it('sin categoría conocida cobra como marketing (la más cara)', () => {
    expect(templateCreditAction(undefined)).toBe('whatsapp_marketing');
    expect(templateCreditAction('rara')).toBe('whatsapp_marketing');
    expect(normalizeTemplateCategory('rara')).toBeNull();
  });
});

describe('fetchTemplateCategory', () => {
  it('lee la categoría de la plantilla con ese nombre exacto', async () => {
    mockFetch({ templates: { data: [{ name: 'promo_2', category: 'UTILITY' }, { name: 'promo', category: 'MARKETING' }] } });
    expect(await fetchTemplateCategory({ wabaId: 'w', accessToken: 't' }, 'promo')).toBe('MARKETING');
  });
  it('devuelve null sin credenciales o si Meta falla', async () => {
    expect(await fetchTemplateCategory({ wabaId: null, accessToken: 't' }, 'promo')).toBeNull();
    global.fetch = jest.fn(async () => {
      throw new Error('red');
    }) as any;
    expect(await fetchTemplateCategory({ wabaId: 'w', accessToken: 't' }, 'promo')).toBeNull();
  });
});

describe('BillingService.chargeTemplate', () => {
  function build(cost: number | null, consume?: () => Promise<any>) {
    const svc: any = Object.create(BillingService.prototype);
    svc.getEffectiveActionCost = jest.fn(async () => cost);
    svc.consume = jest.fn(consume ?? (async () => ({})));
    svc.refund = jest.fn(async () => ({}));
    return svc as BillingService & Record<string, jest.Mock>;
  }
  it('cobra el costo de la acción de la categoría', async () => {
    const svc: any = build(5);
    expect(await svc.chargeTemplate('ten1', 'MARKETING', 'conv1', 'u1')).toBe(5);
    expect(svc.getEffectiveActionCost).toHaveBeenCalledWith('ten1', 'whatsapp_marketing');
    expect(svc.consume).toHaveBeenCalledWith('ten1', { amount: 5, source: 'whatsapp_marketing', referenceId: 'conv1' }, 'u1');
  });
  it('sin costo configurado o en 0 no cobra', async () => {
    for (const cost of [null, 0]) {
      const svc: any = build(cost);
      expect(await svc.chargeTemplate('ten1', 'UTILITY')).toBe(0);
      expect(svc.consume).not.toHaveBeenCalled();
    }
  });
  it('sin balance responde como créditos insuficientes', async () => {
    const svc: any = build(5, async () => {
      throw new NotFoundException('No se encontró balance');
    });
    await expect(svc.chargeTemplate('ten1', 'MARKETING')).rejects.toThrow(BadRequestException);
    await expect(svc.chargeTemplate('ten1', 'MARKETING')).rejects.toThrow(/insuficientes/);
  });
  it('refundTemplate devuelve a la misma acción y no hace nada con 0', async () => {
    const svc: any = build(5);
    await svc.refundTemplate('ten1', 5, 'UTILITY', 'ref');
    expect(svc.refund).toHaveBeenCalledWith('ten1', 5, 'whatsapp_utility', 'ref');
    await svc.refundTemplate('ten1', 0, 'UTILITY');
    expect(svc.refund).toHaveBeenCalledTimes(1);
  });
});

describe('ChatsService.sendTemplateMessage (cobro)', () => {
  function build(cost: number) {
    const svc: any = Object.create(ChatsService.prototype);
    const conversation: any = {
      id: 'conv1',
      recordId: null,
      contactId: '573001112233',
      inbox: { id: 'in1', tenantId: 'ten1', channel: 'whatsapp', accessToken: 't', wabaId: 'w', phoneNumberId: 'p' },
    };
    svc.conversationRepo = { findOne: jest.fn(async () => conversation), save: jest.fn(async (c: any) => c) };
    svc.messageRepo = { create: jest.fn((m: any) => m), save: jest.fn(async (m: any) => m) };
    svc.resolveWhatsAppRecipient = jest.fn(async () => ({ to: '573001112233' }));
    svc.findFlowButtonIndex = jest.fn(() => -1);
    svc.createSystemNote = jest.fn(async () => undefined);
    svc.billingService = billingStub(cost);
    return svc;
  }
  const templates = { data: [{ name: 'promo', language: 'es', category: 'MARKETING', components: [] }] };

  it('cobra con la categoría de Meta aunque el cliente diga "utility"', async () => {
    const svc = build(5);
    mockFetch({ templates, send: { messages: [{ id: 'wamid.1' }] } });
    const msg = await svc.sendTemplateMessage('conv1', 'promo', 'es', [], undefined, undefined, undefined, 'utility', 'u1');
    expect(svc.billingService.chargeTemplate).toHaveBeenCalledWith('ten1', 'MARKETING', 'conv1', 'u1');
    expect(svc.billingService.refundTemplate).not.toHaveBeenCalled();
    expect(msg).toMatchObject({ status: 'sent', creditsCost: 5 });
  });

  it('si Meta no responde la categoría, usa la que manda el cliente', async () => {
    const svc = build(1);
    mockFetch({ templates: { data: [] }, send: { messages: [{ id: 'wamid.1' }] } });
    await svc.sendTemplateMessage('conv1', 'promo', 'es', [], undefined, undefined, undefined, 'utility');
    expect(svc.billingService.chargeTemplate).toHaveBeenCalledWith('ten1', 'UTILITY', 'conv1', undefined);
  });

  it('devuelve el cobro si Meta rechaza la plantilla', async () => {
    const svc = build(5);
    mockFetch({ templates, send: { error: { message: 'Template not approved' } } });
    const msg = await svc.sendTemplateMessage('conv1', 'promo', 'es', []);
    expect(svc.billingService.refundTemplate).toHaveBeenCalledWith('ten1', 5, 'MARKETING', 'conv1');
    expect(msg).toMatchObject({ status: 'failed', creditsCost: 0 });
  });

  it('devuelve el cobro si falla la red al llamar a Meta', async () => {
    const svc = build(5);
    mockFetch({
      templates,
      send: () => {
        throw new Error('ECONNRESET');
      },
    });
    const msg = await svc.sendTemplateMessage('conv1', 'promo', 'es', []);
    expect(svc.billingService.refundTemplate).toHaveBeenCalledWith('ten1', 5, 'MARKETING', 'conv1');
    expect(msg).toMatchObject({ status: 'failed', creditsCost: 0 });
  });

  it('sin créditos no envía nada a Meta', async () => {
    const svc = build(5);
    svc.billingService.chargeTemplate = jest.fn(async () => {
      throw new BadRequestException('Créditos insuficientes. Disponible: 0, requerido: 5');
    });
    const fetchMock = mockFetch({ templates, send: { messages: [{ id: 'x' }] } });
    await expect(svc.sendTemplateMessage('conv1', 'promo', 'es', [])).rejects.toThrow(/Créditos insuficientes/);
    expect(fetchMock.mock.calls.some(([, init]: any) => init?.method === 'POST')).toBe(false);
  });
});

describe('CampaignsService: categoría de la plantilla antes de reservar', () => {
  it('guarda la categoría de Meta en la campaña si el cliente puso otra', async () => {
    const svc: any = Object.create(CampaignsService.prototype);
    svc.inboxRepo = { findOneBy: jest.fn(async () => ({ wabaId: 'w', accessToken: 't' })) };
    svc.campaignRepository = { update: jest.fn(async () => undefined) };
    mockFetch({ templates: { data: [{ name: 'promo', category: 'MARKETING' }] } });
    const campaign: any = { id: 'c1', channel: 'whatsapp', inboxId: 'in1', whatsappTemplateName: 'promo', whatsappTemplateCategory: 'UTILITY' };
    await svc.syncTemplateCategory(campaign);
    expect(svc.campaignRepository.update).toHaveBeenCalledWith('c1', { whatsappTemplateCategory: 'MARKETING' });
    expect(campaign.whatsappTemplateCategory).toBe('MARKETING');
  });
  it('no toca la campaña si coincide o si Meta no responde', async () => {
    const svc: any = Object.create(CampaignsService.prototype);
    svc.inboxRepo = { findOneBy: jest.fn(async () => ({ wabaId: 'w', accessToken: 't' })) };
    svc.campaignRepository = { update: jest.fn(async () => undefined) };
    mockFetch({ templates: { data: [{ name: 'promo', category: 'MARKETING' }] } });
    await svc.syncTemplateCategory({ id: 'c1', channel: 'whatsapp', inboxId: 'in1', whatsappTemplateName: 'promo', whatsappTemplateCategory: 'marketing' });
    mockFetch({ templates: { data: [] } });
    await svc.syncTemplateCategory({ id: 'c1', channel: 'whatsapp', inboxId: 'in1', whatsappTemplateName: 'promo', whatsappTemplateCategory: 'UTILITY' });
    expect(svc.campaignRepository.update).not.toHaveBeenCalled();
  });
});

describe('FlowSenderService.sendFlowTemplate (cobro)', () => {
  function build(cost: number) {
    const svc: any = Object.create(FlowSenderService.prototype);
    svc.logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    svc.inboxRepo = { findOne: jest.fn(async () => ({ id: 'in1', tenantId: 'ten1', channel: 'whatsapp', accessToken: 't', wabaId: 'w', phoneNumberId: 'p' })) };
    svc.resolveTarget = jest.fn(async () => ({ recipient: { to: '573001112233' }, conversation: null }));
    svc.submissions = { startSubmission: jest.fn(async () => undefined) };
    svc.billing = billingStub(cost);
    return svc;
  }
  const input = { inboxId: 'in1', to: '573001112233', templateName: 'encuesta', languageCode: 'es' } as any;
  const templates = { data: [{ name: 'encuesta', category: 'UTILITY' }] };

  it('cobra según la categoría y no devuelve si Meta acepta', async () => {
    const svc = build(1);
    mockFetch({ templates, send: { messages: [{ id: 'wamid.1' }] } });
    const r = await svc.sendFlowTemplate(input);
    expect(r.success).toBe(true);
    expect(svc.billing.chargeTemplate).toHaveBeenCalledWith('ten1', 'UTILITY', r.flowToken);
    expect(svc.billing.refundTemplate).not.toHaveBeenCalled();
  });
  it('devuelve el cobro si Meta rechaza', async () => {
    const svc = build(1);
    mockFetch({ templates, send: { error: { message: 'x' } } });
    const r = await svc.sendFlowTemplate(input);
    expect(r.success).toBe(false);
    expect(svc.billing.refundTemplate).toHaveBeenCalledWith('ten1', 1, 'UTILITY', r.flowToken);
  });
  it('sin créditos no envía ni abre el formulario', async () => {
    const svc = build(1);
    svc.billing.chargeTemplate = jest.fn(async () => {
      throw new BadRequestException('Créditos insuficientes');
    });
    const fetchMock = mockFetch({ templates, send: { messages: [{ id: 'x' }] } });
    const r = await svc.sendFlowTemplate(input);
    expect(r).toMatchObject({ success: false, error: 'Créditos insuficientes' });
    expect(svc.submissions.startSubmission).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([, init]: any) => init?.method === 'POST')).toBe(false);
  });
});

describe('ApiWhatsappAuthController.sendAuthTemplate (cobro)', () => {
  function build(cost: number) {
    const ctrl: any = Object.create(ApiWhatsappAuthController.prototype);
    ctrl.logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    ctrl.resolveTenant = jest.fn(async () => ({ tenantId: 'ten1', role: 'admin' }));
    ctrl.inboxRepo = { findOne: jest.fn(async () => ({ id: 'in1', tenantId: 'ten1', channel: 'whatsapp', accessToken: 't', wabaId: 'w', phoneNumberId: 'p' })) };
    ctrl.resolveTemplateLanguage = jest.fn(async () => 'es');
    ctrl.billing = billingStub(cost);
    return ctrl;
  }
  const body = { inboxId: 'in1', templateName: 'otp', code: '123456', to: '573001112233' };

  it('sin categoría en Meta cobra como autenticación', async () => {
    const ctrl = build(1);
    mockFetch({ templates: { data: [] }, send: { messages: [{ id: 'wamid.1' }] } });
    await ctrl.sendAuthTemplate({ user: { id: 'u1' } }, 'acme', body);
    expect(ctrl.billing.chargeTemplate).toHaveBeenCalledWith('ten1', 'AUTHENTICATION', undefined, 'u1');
    expect(ctrl.billing.refundTemplate).not.toHaveBeenCalled();
  });
  it('devuelve el cobro si Meta rechaza', async () => {
    const ctrl = build(1);
    mockFetch({ templates: { data: [] }, send: { error: { message: 'bad', code: 100 } } });
    await expect(ctrl.sendAuthTemplate({ user: { id: 'u1' } }, 'acme', body)).rejects.toThrow(BadRequestException);
    expect(ctrl.billing.refundTemplate).toHaveBeenCalledWith('ten1', 1, 'AUTHENTICATION');
  });
});

describe('ContactEventsService: plantilla por evento (cobro)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ContactEventsService } = require('../conversions/contact-events.service');
  function build(cost: number) {
    const svc: any = Object.create(ContactEventsService.prototype);
    svc.logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    svc.inboxRepo = { findOneBy: jest.fn(async () => ({ id: 'in1', tenantId: 'ten1', accessToken: 't', wabaId: 'w', phoneNumberId: 'p' })) };
    svc.contactEventRepo = { manager: { query: jest.fn(async () => [{ phone: '+573001112233', first_name: 'Ana' }]) } };
    svc.addMessageToConversation = jest.fn(async () => undefined);
    svc.billing = billingStub(cost);
    return svc;
  }
  const hook = { config: { inboxId: 'in1', templateName: 'pedido', variableMapping: {} } };
  const event = { id: 'ev1', recordId: 'rec1', metadata: {} };
  const templates = { data: [{ name: 'pedido', category: 'UTILITY' }] };

  it('cobra y registra el mensaje si Meta acepta', async () => {
    const svc = build(1);
    mockFetch({ templates, send: { messages: [{ id: 'wamid.1' }] } });
    await svc.sendWhatsAppNotification(hook, event);
    expect(svc.billing.chargeTemplate).toHaveBeenCalledWith('ten1', 'UTILITY', 'ev1');
    expect(svc.billing.refundTemplate).not.toHaveBeenCalled();
    expect(svc.addMessageToConversation).toHaveBeenCalled();
  });
  it('devuelve el cobro si Meta rechaza', async () => {
    const svc = build(1);
    mockFetch({ templates, send: { error: { message: 'x' } } });
    await svc.sendWhatsAppNotification(hook, event);
    expect(svc.billing.refundTemplate).toHaveBeenCalledWith('ten1', 1, 'UTILITY', 'ev1');
  });
  it('sin créditos no envía', async () => {
    const svc = build(1);
    svc.billing.chargeTemplate = jest.fn(async () => {
      throw new BadRequestException('Créditos insuficientes');
    });
    const fetchMock = mockFetch({ templates, send: { messages: [{ id: 'x' }] } });
    await svc.sendWhatsAppNotification(hook, event);
    expect(fetchMock.mock.calls.some(([, init]: any) => init?.method === 'POST')).toBe(false);
  });
});
