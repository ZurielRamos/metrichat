import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BillingService } from '../billing/billing.service';
import { OPENROUTER_USAGE } from '../usage-costs/usage-costs.service';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const FALLBACK_MODEL = 'openai/gpt-4o-mini';

export interface FlowAgentRun {
  content: string;
  flowCalls: { name: string; args: Record<string, any> }[];
  /** `cost`: USD que cobró OpenRouter (suma de todas las rondas). */
  usage: { prompt_tokens: number; completion_tokens: number; cost?: number };
  model: string;
}

/**
 * Cliente de IA (OpenRouter) de los flujos conversacionales: conversación del
 * nodo «Conversación con IA» y transcripción de notas de voz.
 *
 * Las herramientas que puede llamar la IA las define el propio nodo del flujo;
 * este servicio solo las expone al modelo y devuelve qué herramientas se pidieron.
 */
@Injectable()
export class FlowLlmService {
  constructor(
    private readonly config: ConfigService,
    private readonly billing: BillingService,
  ) {}

  /** Modelo del tenant → modelo global → respaldo, con variante de enrutado opcional. */
  private async resolveModel(
    tenantId: string,
    variant?: string | null,
  ): Promise<string> {
    const tenantConfig = await this.billing.getTenantDefaultModel(tenantId);
    let model = tenantConfig.model || '';
    if (!model) {
      const globalConfig = await this.billing.getDefaultModel();
      model = globalConfig.model || '';
    }
    if (!model) model = FALLBACK_MODEL;
    if (variant && !model.includes(':')) model = `${model}:${variant}`;
    return model;
  }

  /**
   * Un turno de conversación con herramientas del flujo. Hasta 3 rondas de
   * herramientas; si se llama una terminal, se corta sin pedir otra respuesta.
   */
  async runAgent(params: {
    tenantId: string;
    flowPrompt: string;
    messages: { role: 'user' | 'assistant'; content: string }[];
    flowTools: any[];
    terminalTools: string[];
    variant?: string | null;
    timeoutMs: number;
  }): Promise<FlowAgentRun> {
    const apiKey = this.config.get<string>('OPENROUTER_API_KEY');
    if (!apiKey) throw new Error('OPENROUTER_API_KEY no configurada');

    const flowToolNames = new Set(
      params.flowTools.map((t) => t.function?.name),
    );
    const model = await this.resolveModel(params.tenantId, params.variant);
    const body: any = {
      model,
      messages: [
        { role: 'system', content: params.flowPrompt },
        ...params.messages,
      ],
      temperature: 0.4,
      max_tokens: 600,
      ...OPENROUTER_USAGE,
    };
    if (params.flowTools.length) {
      body.tools = params.flowTools;
      body.tool_choice = 'auto';
    }

    const usage: FlowAgentRun['usage'] = { prompt_tokens: 0, completion_tokens: 0 };
    let costKnown = true;
    const call = async () => {
      const res = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(params.timeoutMs),
      });
      if (!res.ok)
        throw new Error(
          `OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`,
        );
      const json = await res.json();
      usage.prompt_tokens += json.usage?.prompt_tokens || 0;
      usage.completion_tokens += json.usage?.completion_tokens || 0;
      // Si alguna ronda no trae el costo, se deja sin costo para estimarlo con la tarifa del modelo.
      if (typeof json.usage?.cost === 'number' && costKnown) usage.cost = (usage.cost ?? 0) + json.usage.cost;
      else {
        costKnown = false;
        delete usage.cost;
      }
      return json.choices?.[0]?.message || {};
    };

    const flowCalls: { name: string; args: Record<string, any> }[] = [];
    const terminal = new Set(params.terminalTools);
    let response = await call();
    for (let round = 0; round < 3 && response.tool_calls?.length; round++) {
      body.messages.push({
        role: 'assistant',
        content: response.content || null,
        tool_calls: response.tool_calls,
      });
      let stop = false;
      for (const tc of response.tool_calls) {
        const name: string = tc.function?.name || '';
        let args: Record<string, any> = {};
        try {
          args = JSON.parse(tc.function?.arguments || '{}') || {};
        } catch {
          args = {};
        }
        let result: string;
        if (flowToolNames.has(name)) {
          flowCalls.push({ name, args });
          if (terminal.has(name)) stop = true;
          result = JSON.stringify({ ok: true });
        } else {
          result = JSON.stringify({ error: 'Herramienta no disponible' });
        }
        body.messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: result,
        });
      }
      // Terminó el tramo: el mensaje final viaja en la herramienta.
      if (stop)
        return { content: response.content || '', flowCalls, usage, model };
      response = await call();
    }
    return {
      content: (response.content || '').trim(),
      flowCalls,
      usage,
      model,
    };
  }

  /** Transcribe una nota de voz a texto (modelo STT, con respaldo multimodal). */
  async transcribeAudio(
    audioUrl: string,
  ): Promise<{ text: string; model: string; usage: { prompt_tokens: number; completion_tokens: number; cost?: number } | null }> {
    const apiKey = this.config.get<string>('OPENROUTER_API_KEY');
    if (!apiKey) throw new Error('OPENROUTER_API_KEY no configurada');

    const audioResponse = await fetch(audioUrl);
    if (!audioResponse.ok) {
      throw new Error(`No se pudo descargar el audio: ${audioResponse.status}`);
    }
    const base64Audio = Buffer.from(await audioResponse.arrayBuffer()).toString(
      'base64',
    );
    const ext = new URL(audioUrl).pathname.split('.').pop() || 'ogg';
    const format = ext === 'mp3' ? 'mp3' : 'wav';

    const transcribe = async (model: string, instruction: string) => {
      const response = await this.callOpenRouter(apiKey, {
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instruction },
              { type: 'input_audio', input_audio: { data: base64Audio, format } },
            ],
          },
        ],
        max_tokens: 1000,
        temperature: 0,
        ...OPENROUTER_USAGE,
      });
      return {
        text: response.content?.trim() || 'No se pudo transcribir el audio.',
        model,
        usage: response.usage
          ? {
              prompt_tokens: response.usage.prompt_tokens || 0,
              completion_tokens: response.usage.completion_tokens || 0,
              ...(typeof response.usage.cost === 'number' ? { cost: response.usage.cost } : {}),
            }
          : null,
      };
    };

    try {
      return await transcribe(
        this.config.get<string>('STT_MODEL') || 'openai/whisper-large-v3',
        'Transcribe este audio en español. Devuelve SOLO el texto transcrito, sin comentarios adicionales.',
      );
    } catch {
      return await transcribe(
        'google/gemini-2.0-flash-001',
        'Transcribe este audio en español. Devuelve SOLO la transcripción textual exacta, sin comentarios ni explicaciones.',
      );
    }
  }

  private async callOpenRouter(apiKey: string, body: any): Promise<any> {
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`OpenRouter error: ${await res.text()}`);
    const json = await res.json();
    return { ...(json.choices?.[0]?.message || {}), usage: json.usage };
  }
}
