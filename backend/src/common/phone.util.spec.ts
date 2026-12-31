import {
  fullPhoneDigits,
  phoneColumnsFromFull,
  splitByCallingCodePrefix,
  fullPhoneE164,
  normalizeCountryCode,
  resolveContactPhone,
  splitFullDigits,
  splitInternational,
  sqlFullPhone,
} from './phone.util';

describe('phone.util', () => {
  it('normaliza indicativos', () => {
    expect(normalizeCountryCode('57')).toBe('+57');
    expect(normalizeCountryCode(' + 593 ')).toBe('+593');
    expect(normalizeCountryCode('999')).toBeNull();
    expect(normalizeCountryCode('')).toBeNull();
    expect(normalizeCountryCode(null)).toBeNull();
  });

  it('separa números internacionales', () => {
    expect(splitInternational('+57 304 571 8630')).toEqual({ countryCode: '+57', phone: '3045718630' });
    expect(splitInternational('0034 613 402 333')).toEqual({ countryCode: '+34', phone: '613402333' });
    expect(splitInternational('+999123456789')).toBeNull();
  });

  it('separa dígitos completos (wa_id)', () => {
    expect(splitFullDigits('573045718630')).toEqual({ countryCode: '+57', phone: '3045718630' });
    expect(splitFullDigits('19146435666')).toEqual({ countryCode: '+1', phone: '9146435666' });
    expect(splitFullDigits('522221160471')).toEqual({ countryCode: '+52', phone: '2221160471' });
    expect(splitFullDigits('593992905084')).toEqual({ countryCode: '+593', phone: '992905084' });
    expect(splitFullDigits('123')).toBeNull();
  });

  it('arma el número completo', () => {
    const r = { countryCode: '+57', phone: '3045718630' };
    expect(fullPhoneDigits(r)).toBe('573045718630');
    expect(fullPhoneE164(r)).toBe('+573045718630');
    expect(fullPhoneDigits({ countryCode: null, phone: '573045718630' })).toBe('573045718630');
    expect(fullPhoneDigits({ countryCode: '+57', phone: '' })).toBe('');
    expect(fullPhoneE164(null)).toBe('');
  });

  it('SQL del número completo usa el alias', () => {
    expect(sqlFullPhone('client')).toContain('client.country_code');
    expect(sqlFullPhone('client')).toContain('client.phone');
  });

  describe('resolveContactPhone', () => {
    it('sin teléfono deja ambos en null', () => {
      expect(resolveContactPhone({ phone: '', countryCode: '+57' })).toEqual({ phone: null, countryCode: null });
      expect(resolveContactPhone({})).toEqual({ phone: null, countryCode: null });
    });

    it('exige indicativo cuando hay teléfono', () => {
      expect(() => resolveContactPhone({ phone: '3045718630' })).toThrow(/indicativo/i);
      expect(() => resolveContactPhone({ phone: '3045718630', countryCode: '' })).toThrow(/indicativo/i);
      expect(() => resolveContactPhone({ phone: '3045718630', countryCode: '999' })).toThrow(/no es válido/);
    });

    it('acepta indicativo y número por separado', () => {
      expect(resolveContactPhone({ phone: '304 571 8630', countryCode: '+57' })).toEqual({
        countryCode: '+57',
        phone: '3045718630',
      });
      expect(resolveContactPhone({ phone: '3045718630', countryCode: '57' })).toEqual({
        countryCode: '+57',
        phone: '3045718630',
      });
    });

    it('quita el indicativo repetido', () => {
      expect(resolveContactPhone({ phone: '573045718630', countryCode: '+57' })).toEqual({
        countryCode: '+57',
        phone: '3045718630',
      });
    });

    it('el prefijo del propio número manda', () => {
      expect(resolveContactPhone({ phone: '+19146435666', countryCode: '+57' })).toEqual({
        countryCode: '+1',
        phone: '9146435666',
      });
      expect(resolveContactPhone({ phone: '0057 304 571 8630' })).toEqual({
        countryCode: '+57',
        phone: '3045718630',
      });
    });

    it('rechaza números imposibles', () => {
      expect(() => resolveContactPhone({ phone: '123', countryCode: '+57' })).toThrow(/no es válido/);
    });

    it('edición parcial usa lo guardado', () => {
      const current = { phone: '3045718630', countryCode: '+57' };
      expect(resolveContactPhone({ phone: '3201234567' }, current)).toEqual({ countryCode: '+57', phone: '3201234567' });
      expect(resolveContactPhone({ countryCode: '+52' }, { phone: '2221160471', countryCode: '+57' })).toEqual({
        countryCode: '+52',
        phone: '2221160471',
      });
      expect(resolveContactPhone({ phone: null }, current)).toEqual({ phone: null, countryCode: null });
    });
  });

  it('wa_id con largo atípico igual recibe indicativo', () => {
    expect(splitByCallingCodePrefix('5712345678')).toEqual({ countryCode: '+57', phone: '12345678' });
    expect(phoneColumnsFromFull('5712345678')).toEqual({ countryCode: '+57', phone: '12345678' });
    expect(phoneColumnsFromFull('573045718630')).toEqual({ countryCode: '+57', phone: '3045718630' });
    expect(splitByCallingCodePrefix('9991234567')).toBeNull();
  });

  it('wa_id con largo atípico igual recibe indicativo', () => {
    expect(splitByCallingCodePrefix('5712345678')).toEqual({ countryCode: '+57', phone: '12345678' });
    expect(phoneColumnsFromFull('5712345678')).toEqual({ countryCode: '+57', phone: '12345678' });
    expect(phoneColumnsFromFull('573045718630')).toEqual({ countryCode: '+57', phone: '3045718630' });
    expect(splitByCallingCodePrefix('9991234567')).toBeNull();
  });
});
