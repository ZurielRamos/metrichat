import { UsageCostsService, baseModel } from './usage-costs.service';
import { FlowAiService } from '../conversation-flows/flow-ai.service';
import { FlowLlmService } from '../conversation-flows/flow-llm.service';

const repo = () => ({ create: jest.fn((x) => x), save: jest.fn(async (x) => x) });
const pricesResponse = {
  ok: true,
  json: async () => ({ data: [{ id: 'openai/gpt-4o-mini', pricing: { prompt: '0.00000015', completion: '0.0000006' } }] }),
};

describe('UsageCostsService', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('usa el costo que informa OpenRouter', async () => {
    const r = repo();
    global.fetch = jest.fn() as any;
    const svc = new UsageCostsService(r as any);
    const row = await svc.saveAi({ tenantId: 't1', source: 'flow_ai_conversation', model: 'openai/gpt-4o-mini:nitro', usage: { prompt_tokens: 1000, completion_tokens: 200, cost: 0.00042 }, creditsCharged: 3 });
    expect(row).toMatchObject({ tenantId: 't1', provider: 'openrouter', category: 'ai', costUsd: 0.00042, costEstimated: false, unitsIn: 1000, unitsOut: 200, creditsCharged: 3 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('sin costo informado lo estima con la tarifa del modelo (sin la variante)', async () => {
    global.fetch = jest.fn(async () => pricesResponse) as any;
    const svc = new UsageCostsService(repo() as any);
    const row = await svc.saveAi({ tenantId: 't1', source: 's', model: 'openai/gpt-4o-mini:nitro', usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 } });
    expect(row).toMatchObject({ costEstimated: true });
    expect(row!.costUsd).toBeCloseTo(0.75, 8);
    await svc.saveAi({ tenantId: 't1', source: 's', model: 'openai/gpt-4o-mini', usage: { prompt_tokens: 1 } });
    expect(global.fetch).toHaveBeenCalledTimes(1); // la lista de precios queda en memoria
    expect(baseModel('a/b:free')).toBe('a/b');
  });

  it('sin tokens no registra; sin precio queda sin costo; un fallo no lanza', async () => {
    global.fetch = jest.fn(async () => {
      throw new Error('sin red');
    }) as any;
    const r = repo();
    const svc = new UsageCostsService(r as any);
    expect(await svc.saveAi({ tenantId: 't', source: 's', model: 'x', usage: {} })).toBeNull();
    expect(await svc.saveAi({ tenantId: 't', source: 's', model: 'raro/modelo', usage: { prompt_tokens: 10 } })).toMatchObject({ costUsd: null, costEstimated: false });
    r.save.mockRejectedValueOnce(new Error('db'));
    expect(() => svc.recordAi({ tenantId: 't', source: 's', model: null, usage: { prompt_tokens: 1, cost: 0.1 } })).not.toThrow();
    await new Promise((res) => setImmediate(res));
  });
});

describe('FlowAiService registra el costo de IA', () => {
  const build = (billing: Record<string, jest.Mock>) => {
    const costs = { recordAi: jest.fn() };
    const svc = new FlowAiService({ get: () => 'key' } as any, billing as any, {} as any, costs as any);
    return { svc, costs };
  };

  it('con tarifa: cobra créditos y registra el costo con los créditos cobrados', async () => {
    const billing = { getEffectiveActionCost: jest.fn(async (_t: string, a: string) => (a === 'ai_input_tokens' ? 1000 : 4000)), consume: jest.fn() };
    const { svc, costs } = build(billing);
    await (svc as any).charge('t1', 'f1', { prompt_tokens: 1000, completion_tokens: 500, cost: 0.0004 }, 'conversación', 'openai/gpt-4o-mini');
    expect(billing.consume).toHaveBeenCalledWith('t1', expect.objectContaining({ amount: 3, source: 'flow_ai' }));
    expect(costs.recordAi).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 't1', source: 'flow_ai_conversation', model: 'openai/gpt-4o-mini', creditsCharged: 3, referenceId: 'f1' }));
  });

  it('sin tarifa, o si el cobro falla, igual registra el costo', async () => {
    const free = build({ getEffectiveActionCost: jest.fn(async () => 0), consume: jest.fn() });
    await (free.svc as any).charge('t1', 'f1', { prompt_tokens: 10, completion_tokens: 0 }, 'extracción', 'm');
    expect(free.costs.recordAi).toHaveBeenCalledWith(expect.objectContaining({ source: 'flow_ai_extraction', creditsCharged: 0 }));

    const failing = build({ getEffectiveActionCost: jest.fn(async () => 1000), consume: jest.fn(async () => { throw new Error('sin saldo'); }) });
    await (failing.svc as any).charge('t1', 'f1', { prompt_tokens: 1000 }, 'transcripción', 'm');
    expect(failing.costs.recordAi).toHaveBeenCalledWith(expect.objectContaining({ source: 'flow_ai_transcription', creditsCharged: 0 }));
  });
});

describe('FlowLlmService pide y suma el costo de cada ronda', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  const reply = (message: unknown, usage: unknown) => ({ ok: true, json: async () => ({ choices: [{ message }], usage }) });

  it('suma el costo de las rondas con herramientas', async () => {
    const bodies: any[] = [];
    const responses = [
      reply({ content: '', tool_calls: [{ id: 'c1', function: { name: 'guardar', arguments: '{}' } }] }, { prompt_tokens: 100, completion_tokens: 10, cost: 0.001 }),
      reply({ content: 'listo' }, { prompt_tokens: 120, completion_tokens: 20, cost: 0.002 }),
    ];
    global.fetch = jest.fn(async (_u: string, init: any) => {
      bodies.push(JSON.parse(init.body));
      return responses.shift();
    }) as any;
    const billing = { getTenantDefaultModel: async () => ({ model: 'openai/gpt-4o-mini' }), getDefaultModel: async () => ({}) };
    const llm = new FlowLlmService({ get: () => 'key' } as any, billing as any);
    const run = await llm.runAgent({ tenantId: 't', flowPrompt: 'p', messages: [], flowTools: [{ function: { name: 'guardar' } }], terminalTools: [], timeoutMs: 1000 });
    expect(bodies[0].usage).toEqual({ include: true });
    expect(run.usage).toEqual({ prompt_tokens: 220, completion_tokens: 30, cost: 0.003 });
  });

  it('si una ronda no trae costo, lo deja sin costo para estimarlo', async () => {
    const responses = [
      reply({ content: '', tool_calls: [{ id: 'c1', function: { name: 'guardar', arguments: '{}' } }] }, { prompt_tokens: 100, completion_tokens: 10, cost: 0.001 }),
      reply({ content: 'listo' }, { prompt_tokens: 120, completion_tokens: 20 }),
    ];
    global.fetch = jest.fn(async () => responses.shift()) as any;
    const billing = { getTenantDefaultModel: async () => ({ model: 'm' }), getDefaultModel: async () => ({}) };
    const llm = new FlowLlmService({ get: () => 'key' } as any, billing as any);
    const run = await llm.runAgent({ tenantId: 't', flowPrompt: 'p', messages: [], flowTools: [{ function: { name: 'guardar' } }], terminalTools: [], timeoutMs: 1000 });
    expect(run.usage).toEqual({ prompt_tokens: 220, completion_tokens: 30 });
  });
});
