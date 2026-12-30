import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { SettingsService } from './settings.service';

export interface ExchangeRate {
  /** Pesos colombianos por 1 USD. */
  copPerUsd: number;
  source: 'trm' | 'open-er-api' | 'last-known';
  /** Fecha de la tasa según la fuente (TRM: inicio de vigencia). */
  asOf: string;
}

const CACHE_MS = 60 * 60 * 1000;
const LAST_KNOWN_KEY = 'fx.usdCop';
/** Si ninguna fuente responde, se usa la última tasa guardada mientras no tenga más de 7 días. */
const LAST_KNOWN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Tasa USD → COP automática. Primero la TRM oficial (Superfinanciera, publicada en datos.gov.co);
 * si falla, open.er-api.com. Se guarda en memoria una hora y la última tasa válida queda en la
 * base como respaldo.
 */
@Injectable()
export class ExchangeRateService {
  private readonly logger = new Logger(ExchangeRateService.name);
  private cache: { at: number; rate: ExchangeRate } | null = null;

  constructor(private readonly settings: SettingsService) {}

  async usdToCop(): Promise<ExchangeRate> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.rate;
    const rate = (await this.fromTrm()) ?? (await this.fromOpenErApi());
    if (rate) {
      this.cache = { at: Date.now(), rate };
      await this.settings.set(LAST_KNOWN_KEY, rate).catch(() => undefined);
      return rate;
    }
    const last = await this.settings.getWithDate<ExchangeRate>(LAST_KNOWN_KEY);
    if (last && Date.now() - last.updatedAt.getTime() < LAST_KNOWN_MAX_AGE_MS && last.value?.copPerUsd > 0) {
      return { ...last.value, source: 'last-known' };
    }
    throw new ServiceUnavailableException('No pudimos obtener la tasa de cambio. Intenta de nuevo en unos minutos.');
  }

  private async fetchJson(url: string): Promise<any> {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  private async fromTrm(): Promise<ExchangeRate | null> {
    try {
      const rows = await this.fetchJson('https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1');
      const value = Number(rows?.[0]?.valor);
      if (!(value > 1000 && value < 20000)) throw new Error('TRM fuera de rango');
      return { copPerUsd: value, source: 'trm', asOf: String(rows[0].vigenciadesde).slice(0, 10) };
    } catch (err) {
      this.logger.warn(`TRM no disponible: ${(err as Error).message}`);
      return null;
    }
  }

  private async fromOpenErApi(): Promise<ExchangeRate | null> {
    try {
      const data = await this.fetchJson('https://open.er-api.com/v6/latest/USD');
      const value = Number(data?.rates?.COP);
      if (!(value > 1000 && value < 20000)) throw new Error('tasa fuera de rango');
      return { copPerUsd: value, source: 'open-er-api', asOf: new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10) };
    } catch (err) {
      this.logger.warn(`open.er-api no disponible: ${(err as Error).message}`);
      return null;
    }
  }
}
