/**
 * Teléfonos de contactos: el indicativo (`countryCode`, "+57") y el número nacional (`phone`,
 * "3045718630") se guardan por separado. Estas funciones arman el número completo para mostrarlo,
 * copiarlo o llamar.
 */

type PhoneParts = { countryCode?: string | null; phone?: string | null } | null | undefined;

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** "+57 3045718630" para mostrar. Si el contacto aún no tiene indicativo, muestra el número tal cual. */
export function formatContactPhone(c: PhoneParts): string {
  const national = String(c?.phone ?? "").trim();
  if (!national) return "";
  const code = digits(c?.countryCode);
  return code ? `+${code} ${national}` : national;
}

/** Solo dígitos con indicativo ("573045718630"), para wa.me, búsquedas o comparaciones. */
export function fullPhoneDigits(c: PhoneParts): string {
  const national = digits(c?.phone);
  if (!national) return "";
  return `${digits(c?.countryCode)}${national}`;
}

/** "+573045718630", para enlaces tel:. */
export function fullPhoneE164(c: PhoneParts): string {
  const full = fullPhoneDigits(c);
  return full ? `+${full}` : "";
}
