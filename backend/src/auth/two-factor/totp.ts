import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';

/**
 * TOTP (RFC 6238, HMAC-SHA1, 30 s, 6 dígitos): el formato de Google Authenticator, Microsoft
 * Authenticator, 1Password, Authy, etc. Implementado con `crypto` de Node, sin dependencias.
 */
export const TOTP_PERIOD_S = 30;
export const TOTP_DIGITS = 6;
/** Se acepta el código del paso anterior y del siguiente por desfase de reloj (±30 s). */
const WINDOW = 1;
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Secreto base32 inválido');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Secreto nuevo de 160 bits (lo recomendado por RFC 4226), en base32. */
export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

export function hotp(secret: Buffer, counter: number, digits = TOTP_DIGITS): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const code = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}

export const stepAt = (nowMs: number) => Math.floor(nowMs / 1000 / TOTP_PERIOD_S);

/**
 * Verifica un código. Devuelve el paso de tiempo que coincidió (para impedir reusar el mismo código)
 * o null. `lastStep`: el último paso ya usado; uno igual o anterior se rechaza.
 */
export function verifyTotp(secretB32: string, code: string, opts: { nowMs?: number; lastStep?: number | null } = {}): number | null {
  const clean = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const secret = base32Decode(secretB32);
  const now = stepAt(opts.nowMs ?? Date.now());
  for (let delta = -WINDOW; delta <= WINDOW; delta++) {
    const step = now + delta;
    if (opts.lastStep != null && step <= opts.lastStep) continue;
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, Buffer.from(clean))) return step;
  }
  return null;
}

export function otpauthUrl(secretB32: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret: secretB32, issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_PERIOD_S) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ── Códigos de recuperación ─────────────────────────────

const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L
export const RECOVERY_CODES = 10;

/** Códigos de un solo uso, legibles: XXXXX-XXXXX. */
export function generateRecoveryCodes(count = RECOVERY_CODES): string[] {
  return Array.from({ length: count }, () => {
    const chars = Array.from({ length: 10 }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

export const normalizeRecoveryCode = (code: string) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Se guardan solo sus huellas (como una contraseña): no se pueden volver a leer. */
export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(`metrichat-2fa-recovery:${normalizeRecoveryCode(code)}`).digest('hex');
}

/** Índice del código de recuperación que coincide, o -1. */
export function matchRecoveryCode(hashes: string[], code: string): number {
  const h = Buffer.from(hashRecoveryCode(code));
  return hashes.findIndex((stored) => stored.length === h.length && timingSafeEqual(Buffer.from(stored), h));
}

// ── Cifrado del secreto en la base de datos ─────────────

function key(masterSecret: string): Buffer {
  return createHash('sha256').update(`metrichat-2fa-secret:${masterSecret}`).digest();
}

/** AES-256-GCM. Formato: iv(12).tag(16).cifrado, en base64url. */
export function encryptSecret(plain: string, masterSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(masterSecret), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString('base64url');
}

export function decryptSecret(payload: string, masterSecret: string): string {
  const raw = Buffer.from(payload, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key(masterSecret), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
