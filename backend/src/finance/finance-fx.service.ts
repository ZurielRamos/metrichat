import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { ExchangeRateService } from '../subscriptions/exchange-rate.service';
import { BASE_CURRENCY, todayBogota } from './finance-money';
import { FxRate } from './entities/finance.entity';

export interface ResolvedRate {
  rate: number;
  source: string;
  date: string;
}

/** Una tasa guardada sirve hasta 5 días después (fines de semana y festivos no hay TRM nueva). */
const MAX_STALE_DAYS = 5;
const dayDiff = (a: string, b: string) =>
  Math.abs(new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / 86_400_000;

/**
 * Tasas a COP con histórico diario, para convertir movimientos de cualquier fecha.
 * USD→COP se obtiene automáticamente (TRM). Otras monedas, o fechas sin histórico, requieren
 * que quien registra ingrese la tasa.
 */
@Injectable()
export class FinanceFxService {
  private readonly logger = new Logger(FinanceFxService.name);

  constructor(
    @InjectRepository(FxRate) private readonly rates: Repository<FxRate>,
    private readonly exchange: ExchangeRateService,
  ) {}

  /** Tasa 1 {currency} = X COP vigente en la fecha dada. */
  async rateToBase(currency: string, date: string): Promise<ResolvedRate> {
    if (currency === BASE_CURRENCY) return { rate: 1, source: 'base', date };

    const stored = await this.rates.findOne({
      where: { fromCurrency: currency, toCurrency: BASE_CURRENCY, rateDate: LessThanOrEqual(date) },
      order: { rateDate: 'DESC' },
    });
    if (stored && dayDiff(stored.rateDate, date) <= MAX_STALE_DAYS) {
      return { rate: stored.rate, source: stored.source, date: stored.rateDate };
    }

    const today = todayBogota();
    if (currency === 'USD' && dayDiff(today, date) <= MAX_STALE_DAYS) {
      const live = await this.exchange.usdToCop();
      await this.save('USD', today, live.copPerUsd, live.source);
      return { rate: live.copPerUsd, source: live.source, date: today };
    }
    throw new BadRequestException(`No hay tasa ${currency}→COP para ${date}. Ingresa la tasa de cambio manualmente.`);
  }

  private async save(from: string, rateDate: string, rate: number, source: string) {
    await this.rates
      .createQueryBuilder()
      .insert()
      .values({ fromCurrency: from, toCurrency: BASE_CURRENCY, rateDate, rate, source })
      .orIgnore()
      .execute();
  }

  /** Guarda la TRM del día para mantener el histórico. */
  @Cron('0 7 * * *', { name: 'finance-fx-snapshot', timeZone: 'America/Bogota' })
  async snapshot() {
    try {
      const live = await this.exchange.usdToCop();
      await this.save('USD', todayBogota(), live.copPerUsd, live.source);
    } catch (err) {
      this.logger.warn(`No se pudo guardar la tasa del día: ${(err as Error).message}`);
    }
  }
}
