import type { ElementType } from "react";
import { History, IdCard, LayoutList, MapPin, Phone, ShieldCheck, Target, Users } from "lucide-react";

/** Orden de los grupos conocidos de campos del contacto (mismo criterio que el esquema). */
export const GROUP_ORDER = ["identificacion", "contacto", "demografia", "ubicacion", "segmentacion", "consentimiento", "actividad"];

/** Nombres legibles de los grupos. Un grupo que no esté aquí se muestra con su clave en mayúscula inicial. */
export const GROUP_LABELS: Record<string, string> = {
  identificacion: "Identificación",
  contacto: "Contacto",
  demografia: "Demografía",
  ubicacion: "Ubicación",
  segmentacion: "Segmentación",
  consentimiento: "Consentimiento y etiquetas",
  actividad: "Actividad",
  general: "General",
};

const GROUP_ICONS: Record<string, ElementType> = {
  identificacion: IdCard,
  contacto: Phone,
  demografia: Users,
  ubicacion: MapPin,
  segmentacion: Target,
  consentimiento: ShieldCheck,
  actividad: History,
};

export function groupLabel(key: string): string {
  return GROUP_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

export function groupIcon(key: string): ElementType {
  return GROUP_ICONS[key] ?? LayoutList;
}

/** Ordena claves de grupo: primero los conocidos, luego el resto alfabético y "general" al final. */
export function sortGroupKeys(keys: string[]): string[] {
  return keys.slice().sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a);
    const ib = GROUP_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    if (a === "general") return 1;
    if (b === "general") return -1;
    return a.localeCompare(b);
  });
}
