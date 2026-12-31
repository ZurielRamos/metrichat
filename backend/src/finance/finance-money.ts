/**
 * Dinero y fechas del libro de movimientos.
 *
 * Los montos se guardan como enteros en la unidad menor de su moneda (centavos), nunca como decimales
 * de coma flotante. La moneda base de contabilidad es COP, con 2 decimales (ISO 4217).
 */
export const BASE_CURRENCY = 'COP';
export const BASE_DIGITS = 2;

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'CLP', 'KRW', 'PYG', 'VND', 'UGX', 'XAF', 'XOF']);
const MAX_MAJOR_AMOUNT = 1e12;

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value);
}

export function minorDigits(currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency) ? 0 : 2;
}

/** 12.34 USD → 1234. Rechaza montos no positivos, no finitos o absurdamente grandes. */
export function toMinor(amount: unknown, currency: string, opts: { allowZero?: boolean } = {}): number {
  const n = typeof amount === 'string' && amount.trim() !== '' ? Number(amount) : amount;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new RangeError('Monto inválido');
  if (n < 0 || (n === 0 && !opts.allowZero)) throw new RangeError('El monto debe ser mayor que cero');
  if (n > MAX_MAJOR_AMOUNT) throw new RangeError('Monto demasiado grande');
  const digits = minorDigits(currency);
  return Math.round(Number((n * 10 ** digits).toFixed(4)));
}

export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** minorDigits(currency);
}

/** Equivalente en COP (unidad menor) de un monto en otra moneda, con la tasa 1 {moneda} = {rate} COP. */
export function baseMinorOf(amountMinor: number, currency: string, rate: number): number {
  if (!(rate > 0) || !Number.isFinite(rate)) throw new RangeError('Tasa de cambio inválida');
  return Math.round(toMajor(amountMinor, currency) * rate * 10 ** BASE_DIGITS);
}

/** 'YYYY-MM-DD' válido (fecha real del calendario). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const periodOf = (isoDate: string): string => isoDate.slice(0, 7);
export const isPeriod = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** Fecha de hoy en Colombia (UTC-5, sin horario de verano) como 'YYYY-MM-DD'. */
export function todayBogota(now: Date = new Date()): string {
  return new Date(now.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
}

/** Suma meses a una fecha manteniendo el día ancla (31 → último día del mes si no existe). */
export function addMonthsClamped(isoDate: string, months: number, anchorDay: number): string {
  const [y, m] = isoDate.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(anchorDay, lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type Frequency = 'monthly' | 'quarterly' | 'yearly';
export const FREQUENCY_MONTHS: Record<Frequency, number> = { monthly: 1, quarterly: 3, yearly: 12 };

export function nextRunDate(current: string, frequency: Frequency, anchorDay: number): string {
  return addMonthsClamped(current, FREQUENCY_MONTHS[frequency], anchorDay);
}

/** Celda de CSV segura: evita inyección de fórmulas en Excel y escapa comillas, comas y saltos. */
export function csvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
