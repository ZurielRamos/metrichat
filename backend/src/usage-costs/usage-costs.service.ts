import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsageCost } from './usage-cost.entity';

/** Lo que devuelve OpenRouter en `usage` (con `usage: { include: true }` trae `cost` en USD). */
export interface AiUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  cost?: number;
}

export interface AiUsageRecord {
  tenantId: string | null;
  source: string;
  model: string | null;
  usage: AiUsage | null | undefined;
  creditsCharged?: number;
  referenceId?: string | null;
}

/** Precio por token en USD de un modelo, según la lista pública de OpenRouter. */
interface ModelPrice {
  prompt: number;
  completion: number;
}

const PRICES_TTL_MS = 24 * 60 * 60 * 1000;
const MODELS_URL = 'https://openrouter.ai/api/v1/models';

/** Pedir a OpenRouter que informe el costo de cada respuesta. */
export const OPENROUTER_USAGE = { usage: { include: true } } as const;

/** Modelo sin la variante de enrutado (`openai/gpt-4o-mini:nitro` → `openai/gpt-4o-mini`). */
export const baseModel = (model: string) => model.split(':')[0];

/**
 * Registro del costo de cada uso de IA. Nunca lanza ni demora a quien lo llama: el registro se hace
 * en segundo plano y un fallo solo queda en el log.
 */
@Injectable()
export class UsageCostsService {
  private readonly logger = new Logger(UsageCostsService.name);
  private prices: { at: number; map: Map<string, ModelPrice> } | null = null;
  private loadingPrices: Promise<Map<string, ModelPrice>> | null = null;

  constructor(@InjectRepository(UsageCost) private readonly repo: Repository<UsageCost>) {}

  /** Registra en segundo plano. */
  recordAi(input: AiUsageRecord): void {
    void this.saveAi(input).catch((err) => this.logger.warn(`No se pudo registrar el costo de IA (${input.source}): ${(err as Error).message}`));
  }

  /** Registra y espera (para pruebas o procesos que necesitan el resultado). */
  async saveAi(input: AiUsageRecord): Promise<UsageCost | null> {
    const tokensIn = Math.max(0, Math.round(input.usage?.prompt_tokens ?? 0));
    const tokensOut = Math.max(0, Math.round(input.usage?.completion_tokens ?? 0));
    const reported = input.usage?.cost;
    if (!tokensIn && !tokensOut && !(reported && reported > 0)) return null;

    let costUsd: number | null = typeof reported === 'number' && Number.isFinite(reported) && reported >= 0 ? reported : null;
    let estimated = false;
    if (costUsd === null && input.model) {
      const price = (await this.modelPrices()).get(baseModel(input.model));
      if (price) {
        costUsd = tokensIn * price.prompt + tokensOut * price.completion;
        estimated = true;
      }
    }
    return this.repo.save(
      this.repo.create({
        tenantId: input.tenantId,
        provider: 'openrouter',
        category: 'ai',
        source: input.source.slice(0, 50),
        model: input.model?.slice(0, 120) ?? null,
        unitsIn: tokensIn,
        unitsOut: tokensOut,
        costUsd,
        costEstimated: estimated,
        creditsCharged: Math.max(0, input.creditsCharged ?? 0),
        referenceId: input.referenceId?.slice(0, 100) ?? null,
      }),
    );
  }

  /** Lista de precios de OpenRouter, en memoria 24 horas. Si no responde, se usa la última conocida. */
  private async modelPrices(): Promise<Map<string, ModelPrice>> {
    if (this.prices && Date.now() - this.prices.at < PRICES_TTL_MS) return this.prices.map;
    if (!this.loadingPrices) {
      this.loadingPrices = (async () => {
        try {
          const res = await fetch(MODELS_URL, { signal: AbortSignal.timeout(10_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = (await res.json()) as { data?: { id: string; pricing?: { prompt?: string; completion?: string } }[] };
          const map = new Map<string, ModelPrice>();
          for (const m of json.data ?? []) {
            const prompt = Number(m.pricing?.prompt);
            const completion = Number(m.pricing?.completion);
            if (Number.isFinite(prompt) && Number.isFinite(completion) && prompt >= 0 && completion >= 0) map.set(m.id, { prompt, completion });
          }
          this.prices = { at: Date.now(), map };
          return map;
        } catch (err) {
          this.logger.warn(`No se pudo leer la lista de precios de OpenRouter: ${(err as Error).message}`);
          // Reintenta en 10 minutos (no en cada llamada) con la última lista conocida.
          const map = this.prices?.map ?? new Map<string, ModelPrice>();
          this.prices = { at: Date.now() - PRICES_TTL_MS + 10 * 60 * 1000, map };
          return map;
        } finally {
          this.loadingPrices = null;
        }
      })();
    }
    return this.loadingPrices;
  }
}
