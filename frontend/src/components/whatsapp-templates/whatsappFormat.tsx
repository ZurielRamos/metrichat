import type { ReactNode } from "react";

/**
 * Convierte el texto con formato de WhatsApp en elementos de React, para que la
 * vista previa se vea como en el teléfono:
 *   *negrita*   _cursiva_   ~tachado~   ```monoespaciado```
 * Igual que WhatsApp, el marcador debe ir pegado a texto (sin espacios por dentro)
 * y en límite de palabra, y no cruza saltos de línea.
 */
const MONO_RE = /```([\s\S]+?)```/;
const SPAN_RE = /(?<![\p{L}\p{N}])([*_~])(?=\S)([^\n]*?\S)\1(?![\p{L}\p{N}])/u;

export function renderWhatsAppText(text: string, keyPrefix = "w"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let i = 0;
  while (rest) {
    const mono = MONO_RE.exec(rest);
    const span = SPAN_RE.exec(rest);
    // Gana la que aparezca primero.
    const m = mono && (!span || mono.index <= span.index) ? { kind: "mono" as const, match: mono } : span ? { kind: "span" as const, match: span } : null;
    if (!m) {
      out.push(rest);
      break;
    }
    const { match } = m;
    if (match.index > 0) out.push(rest.slice(0, match.index));
    const key = `${keyPrefix}-${i++}`;
    if (m.kind === "mono") {
      out.push(<code key={key} className="rounded bg-muted px-1 font-mono text-[12px]">{match[1]}</code>);
    } else {
      const inner = renderWhatsAppText(match[2], key);
      const marker = match[1];
      out.push(
        marker === "*" ? <strong key={key} className="font-semibold">{inner}</strong>
          : marker === "_" ? <em key={key}>{inner}</em>
            : <s key={key}>{inner}</s>,
      );
    }
    rest = rest.slice(match.index + match[0].length);
  }
  return out;
}
