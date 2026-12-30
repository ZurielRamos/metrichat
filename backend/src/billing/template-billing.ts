/**
 * Cobro de plantillas de WhatsApp. Meta cobra cada plantilla según su categoría (marketing,
 * utilidad, autenticación); las respuestas dentro de la ventana de 24 horas no se cobran.
 * La categoría se lee de Meta, nunca del cliente, para que no se pueda cobrar una plantilla
 * de marketing como si fuera de utilidad.
 */

const ACTIONS: Record<string, string> = {
  MARKETING: 'whatsapp_marketing',
  UTILITY: 'whatsapp_utility',
  AUTHENTICATION: 'whatsapp_authentication',
};

/** Acción de `credit_costs` de una categoría. Si no se conoce, se cobra como marketing (la más cara). */
export function templateCreditAction(category: string | null | undefined): string {
  return ACTIONS[String(category ?? '').toUpperCase()] ?? ACTIONS.MARKETING;
}

/** Categoría normalizada (MARKETING, UTILITY, AUTHENTICATION) o null si no es una de ellas. */
export function normalizeTemplateCategory(category: unknown): string | null {
  const upper = String(category ?? '').toUpperCase();
  return ACTIONS[upper] ? upper : null;
}

/**
 * Lee de Meta la categoría de una plantilla de la cuenta de WhatsApp. Devuelve null si no se
 * pudo leer (sin credenciales, error de red o plantilla inexistente).
 */
export async function fetchTemplateCategory(
  inbox: { wabaId?: string | null; accessToken?: string | null },
  templateName: string,
): Promise<string | null> {
  if (!inbox?.wabaId || !inbox?.accessToken || !templateName) return null;
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${inbox.wabaId}/message_templates?fields=name,category&name=${encodeURIComponent(templateName)}&limit=50`,
      { headers: { Authorization: `Bearer ${inbox.accessToken}` } },
    );
    const data: any = await res.json();
    const match = (Array.isArray(data?.data) ? data.data : []).find((t: any) => t?.name === templateName);
    return normalizeTemplateCategory(match?.category);
  } catch {
    return null;
  }
}
