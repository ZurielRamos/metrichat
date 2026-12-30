import { BadRequestException } from '@nestjs/common';

/**
 * Reglas puras del registro autoservicio: validación de entradas, normalización y filtros
 * anti-abuso. Sin acceso a base de datos para poder probarlas una por una.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const TEAM_SIZES = ['1-2', '3-4', '5-10', '11+'] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

export const OWNER_ROLES = ['owner', 'sales', 'marketing', 'support', 'operations', 'it', 'other'] as const;
export type OwnerRole = (typeof OWNER_ROLES)[number];

/** Indicativos admitidos para el WhatsApp de contacto. Colombia primero. */
export const PHONE_COUNTRIES = [
  '57', '52', '54', '56', '51', '593', '58', '598', '595', '591', '506', '507', '502', '503', '504', '505', '1', '34',
] as const;

/**
 * Dominios de correo desechable más usados. No es exhaustiva ni pretende serlo: corta el
 * abuso trivial. El control real son el código por correo, el límite por red y el teléfono único.
 */
export const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com',
  '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmailo.com',
  'yopmail.com', 'yopmail.fr', 'trashmail.com', 'trashmail.net', 'getnada.com', 'sharklasers.com',
  'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'moakt.com', 'mohmal.com',
  'emailondeck.com', 'mintemail.com', 'spamgourmet.com', 'mytemp.email', 'tempail.com', 'burnermail.io',
  'inboxkitten.com', 'mailnesia.com', 'mailcatch.com', 'tempr.email', 'discard.email', 'mailsac.com',
  'spambox.us', 'tmpmail.org', 'tmpmail.net', 'harakirimail.com', 'getairmail.com', 'anonbox.net',
  'fakemail.net', 'mail-temporaire.fr', 'jetable.org', 'wegwerfmail.de', 'einrot.com', 'grr.la',
]);

/**
 * Palabras que la aplicación usa como primer segmento de ruta (`/login`, `/admin`...) y que por
 * eso no pueden ser la dirección (slug) de una cuenta: `/${slug}` chocaría con la ruta.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'login', 'register', 'registro', 'onboarding', 'pending', 'setup-password', 'forgot-password', 'f', 'privacy',
  'terms', 'data-deletion', 'api-reference', 'admin', 'api', 'uploads', 'webhooks', 'assets', 'static', 'public',
  'app', 'www', 'metri', 'metrichat', 'soporte', 'support', 'ayuda', 'help', 'billing', 'settings', 'status',
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new BadRequestException('Escribe un correo electrónico válido');
  }
  return email;
}

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1).toLowerCase();
}

export function isDisposableEmail(email: string): boolean {
  const domain = emailDomain(email);
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  // Subdominios de un dominio desechable (algo@x.mailinator.com).
  return [...DISPOSABLE_EMAIL_DOMAINS].some((d) => domain.endsWith(`.${d}`));
}

export function normalizeName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2) throw new BadRequestException('Escribe tu nombre completo');
  if (name.length > 100) throw new BadRequestException('El nombre es demasiado largo (máximo 100 caracteres)');
  return name;
}

export function validatePassword(raw: unknown, email: string): string {
  if (typeof raw !== 'string' || raw.length < MIN_PASSWORD_LENGTH) {
    throw new BadRequestException(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
  }
  if (raw.length > MAX_PASSWORD_LENGTH) throw new BadRequestException('La contraseña es demasiado larga');
  if (raw.trim().toLowerCase() === email) {
    throw new BadRequestException('La contraseña no puede ser igual a tu correo');
  }
  return raw;
}

/** "Mi Empresa S.A.S." -> "mi-empresa-s-a-s". Sin tildes, solo [a-z0-9-], 2 a 40 caracteres. */
export function slugify(raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return base.length >= 2 ? base : 'cuenta';
}

/**
 * Elige un slug libre: el base, luego `-2`...`-9`, y al final uno con sufijo aleatorio.
 * `taken` decide si una dirección ya está en uso (incluye las cuentas eliminadas).
 */
export async function pickSlug(
  companyName: string,
  taken: (slug: string) => Promise<boolean>,
  random: () => string = () => Math.random().toString(36).slice(2, 6),
): Promise<string> {
  const base = slugify(companyName);
  const candidates = [base, ...Array.from({ length: 8 }, (_, i) => `${base}-${i + 2}`)];
  for (const candidate of candidates) {
    if (RESERVED_SLUGS.has(candidate)) continue;
    if (!(await taken(candidate))) return candidate;
  }
  return `${base.slice(0, 35)}-${random()}`;
}

export function normalizeWebsite(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw new BadRequestException('El sitio web no es válido');
  let value = raw.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException('El sitio web no es válido');
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || value.length > 200) {
    throw new BadRequestException('El sitio web no es válido');
  }
  return url.toString();
}

export interface NormalizedPhone {
  country: string;
  national: string;
  /** Formato internacional, p. ej. "+573203191584". Es la clave para detectar pruebas repetidas. */
  e164: string;
}

/**
 * Normaliza el WhatsApp de contacto. Acepta espacios, guiones, paréntesis, ceros iniciales y el
 * indicativo pegado al inicio. En Colombia exige un móvil de 10 dígitos que empiece por 3.
 */
export function normalizePhone(countryRaw: unknown, numberRaw: unknown): NormalizedPhone {
  const country = String(countryRaw ?? '').replace(/\D/g, '');
  if (!(PHONE_COUNTRIES as readonly string[]).includes(country)) {
    throw new BadRequestException('Elige el país de tu número de WhatsApp');
  }
  let national = String(numberRaw ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (national.startsWith(country) && national.length > country.length + 6) {
    national = national.slice(country.length);
  }
  const colombiaMobile = country === '57';
  const valid = colombiaMobile ? /^3\d{9}$/.test(national) : national.length >= 7 && national.length <= 12;
  if (!valid) {
    throw new BadRequestException(
      colombiaMobile
        ? 'Escribe un celular colombiano de 10 dígitos, por ejemplo 320 319 1584'
        : 'Escribe un número de WhatsApp válido, solo con dígitos',
    );
  }
  return { country, national, e164: `+${country}${national}` };
}

export interface OnboardingInput {
  companyName: string;
  teamSize: TeamSize;
  role: OwnerRole;
  website: string | null;
  phone: NormalizedPhone;
  source: Record<string, string> | null;
}

/** Valida y limpia los datos del asistente de configuración. Lanza 400 con un mensaje claro. */
export function validateOnboarding(body: Record<string, unknown> | null | undefined): OnboardingInput {
  const b = body ?? {};
  const companyName = typeof b.companyName === 'string' ? b.companyName.replace(/\s+/g, ' ').trim() : '';
  if (companyName.length < 2) throw new BadRequestException('Escribe el nombre de tu empresa');
  if (companyName.length > 100) throw new BadRequestException('El nombre de la empresa es demasiado largo (máximo 100 caracteres)');

  if (!(TEAM_SIZES as readonly string[]).includes(String(b.teamSize))) {
    throw new BadRequestException('Indica cuántas personas usarán la cuenta');
  }
  if (!(OWNER_ROLES as readonly string[]).includes(String(b.role))) {
    throw new BadRequestException('Elige tu rol en la empresa');
  }

  return {
    companyName,
    teamSize: b.teamSize as TeamSize,
    role: b.role as OwnerRole,
    website: normalizeWebsite(b.website),
    phone: normalizePhone(b.phoneCountry, b.phone),
    source: sanitizeSource(b.source),
  };
}

/** Parámetros de campaña (utm_*, ref...): hasta 8 claves, texto corto. Nunca confía en el cliente. */
export function sanitizeSource(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 8)) {
    if (typeof value !== 'string' || !/^[a-z_]{1,32}$/i.test(key)) continue;
    const clean = value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 100);
    if (clean) out[key.toLowerCase()] = clean;
  }
  return Object.keys(out).length ? out : null;
}
