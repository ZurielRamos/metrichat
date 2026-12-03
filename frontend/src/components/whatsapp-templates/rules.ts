/**
 * Reglas de contenido de las plantillas de WhatsApp, aplicadas en el editor
 * para que el usuario no pueda escribir algo que Meta va a rechazar.
 *
 * Documentado por Meta (templates/components y templates/template-review):
 *  - Encabezado de texto: máx. 60 caracteres, 1 variable y SIN caracteres de formato (Markdown).
 *  - Cuerpo: máx. 1024 caracteres. Admite varias variables.
 *  - Variables posicionales {{1}}, {{2}}…: numeradas en orden, sin caracteres especiales.
 *  - No se admite empezar ni terminar el mensaje con una variable ("dangling parameters").
 *  - Demasiadas variables para el largo del texto también se rechaza.
 *
 * Criterio propio (Meta no lo detalla en esas páginas): en el encabezado y en
 * los botones tampoco se dejan emojis. Si Meta los admite, basta con cambiar
 * `emoji` a true en FIELD_RULES.
 */

export type FieldKind = "header" | "body" | "footer" | "button";

export const FIELD_RULES: Record<FieldKind, { label: string; emoji: boolean; formatting: boolean; variables: boolean }> = {
  header: { label: "el encabezado", emoji: false, formatting: false, variables: true },
  body: { label: "el cuerpo", emoji: true, formatting: true, variables: true },
  footer: { label: "el pie de página", emoji: true, formatting: false, variables: false },
  button: { label: "el texto del botón", emoji: false, formatting: false, variables: false },
};

// Emojis (© ® ™ no cuentan). Incluye banderas, selectores y el keycap.
const EMOJI_RE = /(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200D\uFE0F\u20E3]/gu;
const FORMAT_RE = /[*_~`]/g;
const VARIABLE_RE = /\{\{\s*\d+\s*\}\}/g;
const ANY_BRACES_RE = /\{\{[^}]*\}\}/g;

export const hasEmoji = (t: string) => new RegExp(EMOJI_RE.source, "u").test(t);
export const stripEmoji = (t: string) => t.replace(EMOJI_RE, "");
export const countEmoji = (t: string) => (t.match(new RegExp(EMOJI_RE.source.replace("|[\\u200D\\uFE0F\\u20E3]", ""), "gu")) || []).length;

export interface SanitizeResult {
  value: string;
  removedEmoji: boolean;
  removedFormat: boolean;
  removedVariables: boolean;
}

/** Quita de lo que se escribe (o se pega) lo que el campo no admite. */
export function sanitizeField(kind: FieldKind, input: string): SanitizeResult {
  const rule = FIELD_RULES[kind];
  let value = input;
  let removedEmoji = false;
  let removedFormat = false;
  let removedVariables = false;
  if (!rule.emoji) {
    const next = stripEmoji(value);
    removedEmoji = next !== value;
    value = next;
  }
  if (!rule.formatting) {
    const next = value.replace(FORMAT_RE, "");
    removedFormat = next !== value;
    value = next;
  }
  if (!rule.variables) {
    const next = value.replace(ANY_BRACES_RE, "");
    removedVariables = next !== value;
    value = next;
  }
  // Los campos de una línea no admiten saltos.
  value = value.replace(/[\r\n]+/g, " ");
  return { value, removedEmoji, removedFormat, removedVariables };
}

/** Mensaje para el usuario cuando se quitó algo; null si no se quitó nada. */
export function sanitizeNotice(kind: FieldKind, r: SanitizeResult): string | null {
  const where = FIELD_RULES[kind].label;
  if (r.removedEmoji) return `Meta no admite emojis en ${where}.`;
  if (r.removedFormat) return `Meta no admite negrita, cursiva ni otros formatos (* _ ~ \`) en ${where}.`;
  if (r.removedVariables) return `Meta no admite variables en ${where}.`;
  return null;
}

// ─── Variables ──────────────────────────────────────────────

/** Números de variable en el orden en que aparecen. */
export function variableNumbers(text: string): number[] {
  return (text.match(VARIABLE_RE) || []).map((v) => parseInt(v.replace(/\D/g, ""), 10));
}

/** Renumera las variables 1, 2, 3… según su orden de aparición. */
export function renumberVariables(text: string): string {
  let n = 0;
  return text.replace(VARIABLE_RE, () => `{{${++n}}}`);
}

/** Cuántas variables hay antes de la posición `pos`. */
export function variablesBefore(text: string, pos: number): number {
  return variableNumbers(text.slice(0, pos)).length;
}

export interface Issue {
  message: string;
  /** Si se puede arreglar con «Renumerar variables». */
  fix?: "renumber";
}

export interface Analysis {
  errors: Issue[];
  warnings: Issue[];
}

const TRAILING_NOISE = /[\s.,;:!?¡¿)\]"'»”’…\u200D\uFE0F\p{Extended_Pictographic}]+$/u;
const LEADING_NOISE = /^[\s¡¿("'«“‘\[\u200D\uFE0F\p{Extended_Pictographic}]+/u;

/** Valida las variables y la estructura del cuerpo según las reglas de Meta. */
export function analyzeBody(text: string): Analysis {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  if (!text.trim()) return { errors, warnings };

  const stripped = text.replace(VARIABLE_RE, "");
  if (/\{\{|\}\}/.test(stripped) || /\{\{\s*\}\}/.test(text)) {
    errors.push({ message: "Hay llaves mal escritas. Las variables se escriben con números, por ejemplo {{1}}." });
  }

  const nums = variableNumbers(text);
  if (nums.length > 0) {
    const lead = text.replace(LEADING_NOISE, "");
    if (/^\{\{\s*\d+\s*\}\}/.test(lead)) {
      errors.push({ message: "El mensaje no puede empezar con una variable. Escribe una palabra antes, por ejemplo «Hola»." });
    }
    const tail = text.replace(TRAILING_NOISE, "");
    if (/\{\{\s*\d+\s*\}\}$/.test(tail)) {
      errors.push({ message: "El mensaje no puede terminar con una variable, ni siquiera si solo le sigue un punto o un signo. Agrega texto después de la última variable." });
    }
    if (/\}\}\{\{/.test(text)) {
      errors.push({ message: "Hay dos variables pegadas. Sepáralas con texto, por ejemplo «{{1}} de {{2}}»." });
    }
    const sequential = nums.every((n, i) => n === i + 1);
    if (!sequential) {
      errors.push({ message: "Las variables deben numerarse en orden: {{1}}, {{2}}, {{3}}… sin saltos ni repetidas.", fix: "renumber" });
    }
    const plainLen = stripped.replace(/\s+/g, " ").trim().length;
    if (plainLen / nums.length < 20) {
      warnings.push({ message: "Hay muchas variables para lo corto que es el texto. Meta puede rechazarla: agrega más texto o quita alguna variable." });
    }
  }
  return { errors, warnings };
}

/** El encabezado de texto admite una sola variable. */
export function analyzeHeader(text: string): Analysis {
  const errors: Issue[] = [];
  const nums = variableNumbers(text);
  if (nums.length > 1) errors.push({ message: "El encabezado admite solo 1 variable." });
  if (nums.length === 1 && nums[0] !== 1) errors.push({ message: "La variable del encabezado debe ser {{1}}." });
  return { errors, warnings: [] };
}
