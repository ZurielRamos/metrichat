import { BadRequestException } from '@nestjs/common';
import { TransactionType } from './entities/credit-transaction.entity';

/**
 * Consumo de créditos de una cuenta: nombres legibles de cada origen, filtros de movimientos y
 * rango de fechas. Las fechas se guardan en UTC; los días se agrupan en hora de Colombia.
 */
export const USAGE_TIMEZONE = 'America/Bogota';

/** Nombres de los orígenes que no son acciones de `credit_costs`. */
const SOURCE_LABELS: Record<string, string> = {
  flow_ai: 'IA en flujos de conversación',
  automation_run: 'Automatizaciones',
  campaign_reserve: 'Reserva para campaña',
  initial_grant: 'Créditos iniciales',
  trial_grant: 'Prueba gratis',
  trial_expired: 'Fin de la prueba gratis',
  trial_converted: 'Paso de la prueba al plan',
  plan_credits: 'Créditos del plan',
  plan_expired: 'Fin del plan',
  monthly_renewal: 'Renovación mensual',
  credit_package: 'Paquete de créditos',
  admin_grant: 'Entregados por Metri.chat',
  recharge: 'Recarga',
  credits_expired: 'Vencimiento de créditos',
  consume: 'Consumo',
};

const CAMPAIGN_CHANNELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  email: 'email',
  email_transaccional: 'email transaccional',
  call: 'llamadas',
  voice: 'llamadas',
};

/** Nombre legible de un origen. `costLabels` son los nombres de las acciones de `credit_costs`. */
export function sourceLabel(source: string | null | undefined, costLabels: Map<string, string>): string {
  const s = String(source ?? '').trim();
  if (!s) return 'Otro';
  if (costLabels.has(s)) return costLabels.get(s)!;
  if (SOURCE_LABELS[s]) return SOURCE_LABELS[s];
  if (s.startsWith('campaign_')) {
    const channel = s.slice('campaign_'.length);
    return `Campañas de ${CAMPAIGN_CHANNELS[channel] ?? costLabels.get(channel) ?? channel.replace(/_/g, ' ')}`;
  }
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
}

export type MovementKind = 'all' | 'consumo' | 'entrada' | 'vencimiento';

/** Tipos de movimiento de cada filtro. Las devoluciones van con los consumos. */
export const KIND_TYPES: Record<Exclude<MovementKind, 'all'>, TransactionType[]> = {
  consumo: [TransactionType.CONSUME, TransactionType.REFUND],
  entrada: [TransactionType.GRANT, TransactionType.PURCHASE, TransactionType.ADJUSTMENT],
  vencimiento: [TransactionType.EXPIRE],
};

export function parseKind(kind: unknown): MovementKind {
  const k = String(kind ?? 'all');
  return k === 'consumo' || k === 'entrada' || k === 'vencimiento' ? k : 'all';
}

const MAX_RANGE_DAYS = 400;

/**
 * Rango de fechas [from, to) a partir de dos instantes ISO. Sin fechas: los últimos 30 días.
 * Rechaza fechas inválidas, rangos invertidos y rangos de más de 400 días.
 */
export function parseRange(from: unknown, to: unknown, now = new Date()): { from: Date; to: Date } {
  const end = to ? new Date(String(to)) : now;
  const start = from ? new Date(String(from)) : new Date(end.getTime() - 30 * 86_400_000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException('Fechas inválidas');
  if (start >= end) throw new BadRequestException('La fecha inicial debe ser anterior a la final');
  if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * 86_400_000) throw new BadRequestException(`El rango no puede pasar de ${MAX_RANGE_DAYS} días`);
  return { from: start, to: end };
}

export function parsePage(limit: unknown, offset: unknown): { limit: number; offset: number } {
  const l = Math.floor(Number(limit));
  const o = Math.floor(Number(offset));
  return { limit: Number.isFinite(l) && l > 0 ? Math.min(l, 100) : 25, offset: Number.isFinite(o) && o > 0 ? o : 0 };
}
