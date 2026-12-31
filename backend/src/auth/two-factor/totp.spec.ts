import {
  base32Decode,
  base32Encode,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  hotp,
  matchRecoveryCode,
  otpauthUrl,
  stepAt,
  verifyTotp,
} from './totp';

// Vectores de RFC 6238 (SHA1, secreto ASCII "12345678901234567890").
const RFC_SECRET = Buffer.from('12345678901234567890');
const RFC_VECTORS: [number, string][] = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

describe('TOTP', () => {
  it('cumple los vectores de prueba de RFC 6238', () => {
    for (const [t, expected] of RFC_VECTORS) expect(hotp(RFC_SECRET, Math.floor(t / 30), 8)).toBe(expected);
  });

  it('base32 ida y vuelta (y el vector de RFC 4648)', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Decode('MZXW6YTBOI').toString()).toBe('foobar');
    const s = generateSecret();
    expect(s).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(s)).toHaveLength(20);
    expect(() => base32Decode('abc!')).toThrow();
  });

  it('acepta el código actual y ±30 s, y rechaza el resto', () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1111111111_000;
    const step = stepAt(now);
    const code = (s: number) => hotp(RFC_SECRET, s);
    expect(verifyTotp(secret, code(step), { nowMs: now })).toBe(step);
    expect(verifyTotp(secret, code(step - 1), { nowMs: now })).toBe(step - 1);
    expect(verifyTotp(secret, code(step + 1), { nowMs: now })).toBe(step + 1);
    expect(verifyTotp(secret, code(step - 2), { nowMs: now })).toBeNull();
    expect(verifyTotp(secret, '12345', { nowMs: now })).toBeNull();
    expect(verifyTotp(secret, 'abcdef', { nowMs: now })).toBeNull();
    expect(verifyTotp(secret, ` ${code(step).slice(0, 3)} ${code(step).slice(3)} `, { nowMs: now })).toBe(step);
  });

  it('no deja reusar un código ya usado', () => {
    const secret = base32Encode(RFC_SECRET);
    const now = 1111111111_000;
    const step = stepAt(now);
    expect(verifyTotp(secret, hotp(RFC_SECRET, step), { nowMs: now, lastStep: step })).toBeNull();
    expect(verifyTotp(secret, hotp(RFC_SECRET, step - 1), { nowMs: now, lastStep: step - 1 })).toBeNull();
    expect(verifyTotp(secret, hotp(RFC_SECRET, step + 1), { nowMs: now, lastStep: step })).toBe(step + 1);
  });

  it('arma la dirección otpauth para las apps', () => {
    expect(otpauthUrl('ABC', 'ana@metrichat.co', 'Metri.chat')).toBe(
      'otpauth://totp/Metri.chat%3Aana%40metrichat.co?secret=ABC&issuer=Metri.chat&algorithm=SHA1&digits=6&period=30',
    );
  });
});

describe('Códigos de recuperación', () => {
  it('son únicos, legibles y se validan sin importar guiones ni mayúsculas', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    const hashes = codes.map(hashRecoveryCode);
    expect(matchRecoveryCode(hashes, codes[3].toLowerCase().replace('-', ' '))).toBe(3);
    expect(matchRecoveryCode(hashes, 'XXXXX-XXXXX')).toBe(-1);
  });
});

describe('Cifrado del secreto', () => {
  it('cifra y descifra; con otra clave falla', () => {
    const enc = encryptSecret('JBSWY3DPEHPK3PXP', 'clave-1');
    expect(enc).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret(enc, 'clave-1')).toBe('JBSWY3DPEHPK3PXP');
    expect(encryptSecret('JBSWY3DPEHPK3PXP', 'clave-1')).not.toBe(enc); // iv aleatorio
    expect(() => decryptSecret(enc, 'clave-2')).toThrow();
  });
});
