import { BadRequestException } from '@nestjs/common';
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/min';

/**
 * Teléfonos de contactos: el indicativo y el número se guardan por separado.
 *
 * - `country_code`: con signo más, p. ej. "+57", "+1", "+593".
 * - `phone`: número nacional, solo dígitos, sin indicativo, p. ej. "3045718630".
 *
 * Todo lo que necesite el número completo (enviar un mensaje, buscar un contacto que escribe por
 * WhatsApp, hashear para Meta/Google) debe usar `fullPhoneDigits` / `fullPhoneE164` o, en SQL,
 * `sqlFullPhone`. Nunca leer `phone` suelto para eso.
 */

const VALID_CALLING_CODES: ReadonlySet<string> = new Set(
  getCountries().map((c) => getCountryCallingCode(c)),
);

export interface SplitPhone {
  /** Con signo más: "+57". */
  countryCode: string;
  /** Número nacional, solo dígitos. */
  phone: string;
}

export const COUNTRY_CODE_REQUIRED_MESSAGE =
  'Indica el indicativo del país (por ejemplo +57) junto con el teléfono.';

export function digitsOnly(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

/** "57", "+57" o " + 57 " → "+57". Devuelve null si no es un indicativo de país real. */
export function normalizeCountryCode(raw: unknown): string | null {
  const digits = digitsOnly(raw);
  if (!digits || !VALID_CALLING_CODES.has(digits)) return null;
  return `+${digits}`;
}

/** ¿El texto ya trae su propio indicativo (empieza por + o por 00)? */
export function hasInternationalPrefix(raw: unknown): boolean {
  return /^\s*(\+|00)/.test(String(raw ?? ''));
}

/**
 * Separa un número internacional ("+573045718630", "573045718630", "0057 304 571 8630") en
 * indicativo y número nacional. Devuelve null si no se reconoce un país o el largo no es posible.
 */
export function splitInternational(raw: unknown): SplitPhone | null {
  let digits = digitsOnly(raw);
  if (/^\s*00/.test(String(raw ?? ''))) digits = digits.replace(/^00/, '');
  if (digits.length < 7 || digits.length > 15) return null;
  const parsed = parsePhoneNumberFromString(`+${digits}`);
  if (!parsed || !parsed.isPossible()) return null;
  return { countryCode: `+${parsed.countryCallingCode}`, phone: String(parsed.nationalNumber) };
}

/** Número completo solo con dígitos ("573045718630"), listo para WhatsApp, SMS o llamadas. */
export function fullPhoneDigits(
  record: { countryCode?: string | null; phone?: string | null } | null | undefined,
): string {
  if (!record) return '';
  const national = digitsOnly(record.phone);
  if (!national) return '';
  return `${digitsOnly(record.countryCode)}${national}`;
}

/** Igual que `fullPhoneDigits` pero con signo más ("+573045718630"). Vacío si no hay teléfono. */
export function fullPhoneE164(
  record: { countryCode?: string | null; phone?: string | null } | null | undefined,
): string {
  const digits = fullPhoneDigits(record);
  return digits ? `+${digits}` : '';
}

/**
 * Expresión SQL con el número completo solo en dígitos para una tabla `clients` con alias.
 * Si el contacto aún no tiene indicativo (dato anterior a la separación) devuelve el número tal cual.
 */
export function sqlFullPhone(alias: string): string {
  return `(regexp_replace(COALESCE(${alias}.country_code, ''), '\\D', '', 'g') || regexp_replace(COALESCE(${alias}.phone, ''), '\\D', '', 'g'))`;
}

export interface ResolvedPhone {
  phone: string | null;
  countryCode: string | null;
}

/**
 * Valida y normaliza el teléfono que llega de una pantalla, la API, un formulario o un flujo.
 *
 * Reglas:
 * - Sin teléfono: ambos campos quedan en null.
 * - Con teléfono: el indicativo es obligatorio. Puede venir en `countryCode` o dentro del propio
 *   número (+57..., 0057...). Si el número trae su indicativo, ese manda.
 * - Si el número viene con el indicativo repetido ("573045718630" + "+57"), se quita la repetición.
 * - El resultado es `{ countryCode: "+57", phone: "3045718630" }`.
 *
 * `current` son los valores ya guardados, para ediciones parciales (cambiar solo el número o solo
 * el indicativo).
 */
export function resolveContactPhone(
  input: { phone?: unknown; countryCode?: unknown },
  current?: { phone?: string | null; countryCode?: string | null },
): ResolvedPhone {
  const phoneRaw = 'phone' in input ? input.phone : current?.phone;
  const codeRaw = 'countryCode' in input ? input.countryCode : current?.countryCode;

  const phoneText = String(phoneRaw ?? '').trim();
  if (!digitsOnly(phoneText)) return { phone: null, countryCode: null };

  if (hasInternationalPrefix(phoneText)) {
    const split = splitInternational(phoneText);
    if (!split) {
      throw new BadRequestException({
        message: 'El teléfono no es válido. Revisa el indicativo y el número.',
        code: 'PHONE_INVALID',
      });
    }
    return split;
  }

  const countryCode = normalizeCountryCode(codeRaw);
  if (!countryCode) {
    const given = String(codeRaw ?? '').trim();
    throw new BadRequestException({
      message: given ? `El indicativo "${given}" no es válido.` : COUNTRY_CODE_REQUIRED_MESSAGE,
      code: 'COUNTRY_CODE_REQUIRED',
    });
  }

  let national = digitsOnly(phoneText);
  const codeDigits = countryCode.slice(1);
  if (national.startsWith(codeDigits)) {
    const repeated = splitInternational(`+${national}`);
    if (repeated && repeated.countryCode === countryCode) national = repeated.phone;
  }

  const parsed = parsePhoneNumberFromString(`${countryCode}${national}`);
  if (!parsed || !parsed.isPossible() || `+${parsed.countryCallingCode}` !== countryCode) {
    throw new BadRequestException({
      message: `El teléfono no es válido para el indicativo ${countryCode}.`,
      code: 'PHONE_INVALID',
    });
  }
  return { countryCode, phone: String(parsed.nationalNumber) };
}

/**
 * Para ETL, sincronizaciones y mensajes entrantes: no lanza errores. Devuelve el teléfono ya
 * separado, o null si no hay forma segura de saber el indicativo.
 */
export function tryResolveContactPhone(
  input: { phone?: unknown; countryCode?: unknown },
  current?: { phone?: string | null; countryCode?: string | null },
): ResolvedPhone | null {
  try {
    return resolveContactPhone(input, current);
  } catch {
    return null;
  }
}

/**
 * Número completo recibido sin signo (p. ej. el `wa_id` de WhatsApp: "573045718630").
 * Si no se reconoce el país devuelve null.
 */
export function splitFullDigits(raw: unknown): SplitPhone | null {
  return splitInternational(`+${digitsOnly(raw)}`);
}

/**
 * Columnas `phone` + `countryCode` a partir de un número completo con indicativo y sin signo (el
 * `wa_id` de WhatsApp, el teléfono de SendPulse: "573045718630"). Pensado para mensajes entrantes
 * y sincronizaciones, que no pueden rechazarse: si no se reconoce el país, se guarda el número tal
 * cual y sin indicativo (el número completo sigue siendo el mismo) y se avisa en el log.
 */
export function phoneColumnsFromFull(raw: unknown): ResolvedPhone {
  const digits = digitsOnly(raw);
  if (!digits) return { phone: null, countryCode: null };
  const split = splitFullDigits(digits) ?? splitByCallingCodePrefix(digits);
  if (split) return { phone: split.phone, countryCode: split.countryCode };
  console.warn(`[Phone] No se reconoció el indicativo de ${digits}; se guarda sin indicativo`);
  return { phone: digits, countryCode: null };
}

/**
 * Teléfono de una fila importada (archivo, hoja de cálculo). Devuelve el teléfono separado o, si no
 * hay forma segura de saber el indicativo, `resolved: false` con el número en dígitos y sin indicativo
 * para que la validación rechace la fila.
 *
 * El indicativo sale, en este orden, de: el propio número (+57..., 00...), la columna de indicativo
 * del archivo, el indicativo por defecto elegido en la importación y, si el número viene completo
 * (11 dígitos o más) y no hay columna de indicativo, del prefijo reconocido.
 */
export function resolveImportedPhone(
  rawPhone: unknown,
  fileCountryCode?: unknown,
  defaultCountryCode?: unknown,
): { resolved: boolean; phone: string; countryCode: string | null } {
  const raw = String(rawPhone ?? '');
  const full = digitsOnly(raw);
  const fileCode = String(fileCountryCode ?? '').trim();
  const attempts: Array<{ phone: string; countryCode?: string }> = [];
  if (hasInternationalPrefix(raw)) attempts.push({ phone: raw });
  if (fileCode) attempts.push({ phone: raw, countryCode: fileCode });
  if (defaultCountryCode) attempts.push({ phone: raw, countryCode: String(defaultCountryCode) });
  for (const attempt of attempts) {
    const resolved = tryResolveContactPhone(attempt);
    if (resolved && resolved.phone && resolved.countryCode) {
      return { resolved: true, phone: resolved.phone, countryCode: resolved.countryCode };
    }
  }
  const guessed = !fileCode && full.length >= 11 ? splitFullDigits(full) : null;
  if (guessed) return { resolved: true, phone: guessed.phone, countryCode: guessed.countryCode };
  return { resolved: false, phone: full, countryCode: fileCode || null };
}

/**
 * Último recurso para números que ya vienen en formato internacional (wa_id de WhatsApp): los
 * indicativos de país no son prefijo unos de otros, así que el primero que coincide es el único
 * posible. No valida el largo exacto del número nacional (solo 6 a 14 dígitos), por eso solo se usa
 * donde rechazar el número perdería un mensaje.
 */
export function splitByCallingCodePrefix(raw: unknown): SplitPhone | null {
  const digits = digitsOnly(raw);
  if (digits.length < 8 || digits.length > 15) return null;
  for (const len of [1, 2, 3]) {
    const code = digits.slice(0, len);
    if (VALID_CALLING_CODES.has(code)) {
      const national = digits.slice(len);
      return national.length >= 6 ? { countryCode: `+${code}`, phone: national } : null;
    }
  }
  return null;
}
