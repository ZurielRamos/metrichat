import { BadRequestException } from '@nestjs/common';
import {
  isDisposableEmail,
  normalizeEmail,
  normalizeName,
  normalizePhone,
  normalizeWebsite,
  pickSlug,
  sanitizeSource,
  slugify,
  validateOnboarding,
  validatePassword,
} from './signup.rules';

describe('normalizeEmail', () => {
  it('pasa a minúsculas y recorta espacios', () => {
    expect(normalizeEmail('  Victor@Empresa.COM ')).toBe('victor@empresa.com');
  });
  it.each(['', 'sin-arroba', 'a@b', 'a b@c.com', '@dominio.com', undefined, null, 123])('rechaza %p', (value) => {
    expect(() => normalizeEmail(value)).toThrow(BadRequestException);
  });
  it('rechaza correos de más de 254 caracteres', () => {
    expect(() => normalizeEmail(`${'a'.repeat(250)}@x.com`)).toThrow(BadRequestException);
  });
});

describe('isDisposableEmail', () => {
  it('detecta dominios temporales conocidos', () => {
    expect(isDisposableEmail('x@mailinator.com')).toBe(true);
    expect(isDisposableEmail('x@YOPMAIL.com'.toLowerCase())).toBe(true);
  });
  it('detecta subdominios de un dominio temporal', () => {
    expect(isDisposableEmail('x@algo.mailinator.com')).toBe(true);
  });
  it('no confunde dominios legítimos que contienen la palabra', () => {
    expect(isDisposableEmail('x@gmail.com')).toBe(false);
    expect(isDisposableEmail('x@notmailinator.com')).toBe(false);
    expect(isDisposableEmail('x@empresa.co')).toBe(false);
  });
});

describe('normalizeName', () => {
  it('colapsa espacios', () => {
    expect(normalizeName('  Victor   Ramos ')).toBe('Victor Ramos');
  });
  it('rechaza vacío, de una letra o demasiado largo', () => {
    expect(() => normalizeName('')).toThrow(BadRequestException);
    expect(() => normalizeName('A')).toThrow(BadRequestException);
    expect(() => normalizeName('x'.repeat(101))).toThrow(BadRequestException);
  });
});

describe('validatePassword', () => {
  it('acepta 8 caracteres', () => {
    expect(validatePassword('12345678', 'a@b.co')).toBe('12345678');
  });
  it('rechaza corta, muy larga o igual al correo', () => {
    expect(() => validatePassword('1234567', 'a@b.co')).toThrow(BadRequestException);
    expect(() => validatePassword('x'.repeat(129), 'a@b.co')).toThrow(BadRequestException);
    expect(() => validatePassword('A@B.co', 'a@b.co')).toThrow(BadRequestException);
    expect(() => validatePassword(undefined, 'a@b.co')).toThrow(BadRequestException);
  });
});

describe('slugify y pickSlug', () => {
  it('quita tildes y signos', () => {
    expect(slugify('Peluquería Ñandú S.A.S.')).toBe('peluqueria-nandu-s-a-s');
  });
  it('usa "cuenta" si no queda nada útil', () => {
    expect(slugify('***')).toBe('cuenta');
    expect(slugify('a')).toBe('cuenta');
  });
  it('limita a 40 caracteres sin dejar guion al final', () => {
    const slug = slugify('palabra '.repeat(20));
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
  });
  it('devuelve el slug base si está libre', async () => {
    expect(await pickSlug('Mi Tienda', async () => false)).toBe('mi-tienda');
  });
  it('agrega sufijo numérico si el base está ocupado', async () => {
    const taken = new Set(['mi-tienda', 'mi-tienda-2']);
    expect(await pickSlug('Mi Tienda', async (s) => taken.has(s))).toBe('mi-tienda-3');
  });
  it('nunca devuelve una ruta reservada de la aplicación', async () => {
    const slug = await pickSlug('Login', async () => false);
    expect(slug).not.toBe('login');
    expect(slug).toBe('login-2');
    expect(await pickSlug('Admin', async () => false)).toBe('admin-2');
  });
  it('cae a un sufijo aleatorio cuando se agotan los números', async () => {
    const slug = await pickSlug('Mi Tienda', async (s) => !s.endsWith('-zzzz'), () => 'zzzz');
    expect(slug).toBe('mi-tienda-zzzz');
  });
});

describe('normalizeWebsite', () => {
  it('es opcional', () => {
    expect(normalizeWebsite('')).toBeNull();
    expect(normalizeWebsite(undefined)).toBeNull();
    expect(normalizeWebsite('   ')).toBeNull();
  });
  it('agrega https si falta', () => {
    expect(normalizeWebsite('empresa.com')).toBe('https://empresa.com/');
  });
  it('rechaza lo que no es un sitio web', () => {
    expect(() => normalizeWebsite('no es url')).toThrow(BadRequestException);
    expect(() => normalizeWebsite('javascript:alert(1)')).toThrow(BadRequestException);
    expect(() => normalizeWebsite(`https://${'a'.repeat(200)}.com`)).toThrow(BadRequestException);
    expect(() => normalizeWebsite(123)).toThrow(BadRequestException);
  });
});

describe('normalizePhone', () => {
  it('Colombia: acepta espacios, guiones y paréntesis', () => {
    expect(normalizePhone('57', '320 319 1584').e164).toBe('+573203191584');
    expect(normalizePhone('57', '(320) 319-1584').e164).toBe('+573203191584');
  });
  it('Colombia: quita un cero inicial y el indicativo pegado', () => {
    expect(normalizePhone('57', '03203191584').e164).toBe('+573203191584');
    expect(normalizePhone('57', '573203191584').e164).toBe('+573203191584');
    expect(normalizePhone('+57', '+57 320 319 1584').e164).toBe('+573203191584');
  });
  it('Colombia: exige un celular de 10 dígitos que empiece por 3', () => {
    expect(() => normalizePhone('57', '1234567890')).toThrow(BadRequestException);
    expect(() => normalizePhone('57', '320319158')).toThrow(BadRequestException);
    expect(() => normalizePhone('57', '')).toThrow(BadRequestException);
  });
  it('otros países: largo razonable', () => {
    expect(normalizePhone('52', '55 1234 5678').e164).toBe('+525512345678');
    expect(() => normalizePhone('52', '123')).toThrow(BadRequestException);
  });
  it('rechaza un país que no está en la lista', () => {
    expect(() => normalizePhone('999', '3203191584')).toThrow(BadRequestException);
    expect(() => normalizePhone(undefined, '3203191584')).toThrow(BadRequestException);
  });
  it('el mismo número escrito distinto da la misma clave (detecta pruebas repetidas)', () => {
    const a = normalizePhone('57', '320 319 1584').e164;
    const b = normalizePhone('57', '+57-3203191584').e164;
    expect(a).toBe(b);
  });
});

describe('sanitizeSource', () => {
  it('conserva utm_* y limpia el texto', () => {
    expect(sanitizeSource({ utm_source: ' google ', utm_campaign: '<script>x</script>' })).toEqual({
      utm_source: 'google',
      utm_campaign: 'scriptx/script',
    });
  });
  it('ignora claves raras, valores no texto y entradas que no son objeto', () => {
    expect(sanitizeSource({ 'bad key!': 'x', n: 5 })).toBeNull();
    expect(sanitizeSource('texto')).toBeNull();
    expect(sanitizeSource(['a'])).toBeNull();
    expect(sanitizeSource(null)).toBeNull();
  });
  it('acepta como máximo 8 claves y 100 caracteres por valor', () => {
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`key_${String.fromCharCode(97 + i)}`, 'v']));
    expect(Object.keys(sanitizeSource(many)!)).toHaveLength(8);
    expect(sanitizeSource({ ref: 'x'.repeat(500) })!.ref).toHaveLength(100);
  });
});

describe('validateOnboarding', () => {
  const valid = { companyName: '  Mi   Empresa ', teamSize: '3-4', role: 'sales', phoneCountry: '57', phone: '320 319 1584' };

  it('limpia y normaliza todo', () => {
    const out = validateOnboarding({ ...valid, website: 'empresa.com', source: { utm_source: 'meta' } });
    expect(out).toMatchObject({
      companyName: 'Mi Empresa',
      teamSize: '3-4',
      role: 'sales',
      website: 'https://empresa.com/',
      source: { utm_source: 'meta' },
    });
    expect(out.phone.e164).toBe('+573203191584');
  });
  it('el nombre de la empresa es obligatorio', () => {
    expect(() => validateOnboarding({ ...valid, companyName: '' })).toThrow('Escribe el nombre de tu empresa');
    expect(() => validateOnboarding({ ...valid, companyName: 'x'.repeat(101) })).toThrow(BadRequestException);
  });
  it('rechaza tamaño de equipo o rol fuera de la lista', () => {
    expect(() => validateOnboarding({ ...valid, teamSize: '500' })).toThrow(BadRequestException);
    expect(() => validateOnboarding({ ...valid, role: 'hacker' })).toThrow(BadRequestException);
  });
  it('el sitio web es opcional', () => {
    expect(validateOnboarding(valid).website).toBeNull();
  });
  it('tolera un cuerpo vacío o nulo con un error claro', () => {
    expect(() => validateOnboarding(null)).toThrow(BadRequestException);
    expect(() => validateOnboarding(undefined)).toThrow(BadRequestException);
  });
});
