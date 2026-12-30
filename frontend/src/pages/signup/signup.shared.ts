/** Constantes y reglas compartidas por las pantallas del registro (sin componentes). */

export const STEPS = ['Tu cuenta', 'Verificar correo', 'Tu empresa'] as const;

/** Estilos de campo compartidos por las pantallas del registro (los mismos del login). */
export const fieldClass =
  'w-full px-4 py-2.5 rounded-lg border text-sm text-gray-900 placeholder:text-gray-400 bg-[#f6f7fb] outline-none transition-all focus:bg-white focus:ring-2 focus:ring-[#454898]/30 focus:border-[#454898] border-gray-200';
export const primaryBtn =
  'relative w-full bg-[#454898] hover:bg-[#383b7d] text-white font-medium py-2.5 px-4 rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed text-sm overflow-hidden shadow-md shadow-[#454898]/20';

/** Clave donde se guarda el correo mientras se verifica (sobrevive a recargar la página). */
export const SIGNUP_EMAIL_KEY = 'signupEmail';

/** Misma regla del servidor: en Colombia, un celular de 10 dígitos que empieza por 3. */
export function isPhoneValid(country: string, raw: string): boolean {
  let digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.startsWith(country) && digits.length > country.length + 6) digits = digits.slice(country.length);
  return country === '57' ? /^3\d{9}$/.test(digits) : digits.length >= 7 && digits.length <= 12;
}
