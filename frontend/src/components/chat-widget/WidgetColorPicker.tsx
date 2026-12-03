import { useEffect, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, MessageCircle, MessageSquare, PanelTop, Pipette, Send } from "lucide-react";
import { inputClass } from "@/components/form-ui";

const PRESETS = [
  { value: "#1e3a5f", name: "Azul marino" },
  { value: "#2563eb", name: "Azul" },
  { value: "#7c3aed", name: "Violeta" },
  { value: "#059669", name: "Verde" },
  { value: "#dc2626", name: "Rojo" },
  { value: "#ea580c", name: "Naranja" },
  { value: "#0891b2", name: "Turquesa" },
  { value: "#000000", name: "Negro" },
];

const AFFECTS = [
  { Icon: MessageCircle, label: "Burbuja flotante", desc: "El botón redondo que ven tus visitantes en tu sitio." },
  { Icon: PanelTop, label: "Encabezado", desc: "La barra superior de la ventana del chat." },
  { Icon: MessageSquare, label: "Mensajes del visitante", desc: "Las burbujas con lo que escribe quien te contacta." },
  { Icon: Send, label: "Botón de enviar", desc: "El botón junto al campo de escritura." },
];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function expand(hex: string): string {
  const h = hex.toLowerCase();
  return h.length === 4 ? "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h;
}

/** Relación de contraste (WCAG) entre el color elegido y el texto blanco que se escribe encima. */
function contrastWithWhite(hex: string): number {
  const h = expand(hex).slice(1);
  const channel = (i: number) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return 1.05 / (luminance + 0.05);
}

/** Selector del color principal del widget de chat, con explicación de dónde se aplica y aviso de legibilidad. */
export function WidgetColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const safeValue = HEX.test(value) ? expand(value) : "#1e3a5f";
  const draftValid = HEX.test(draft.trim());
  const readable = contrastWithWhite(safeValue) >= 4.5;
  const presetName = PRESETS.find((p) => p.value === safeValue)?.name;

  const commit = (text: string) => {
    setDraft(text);
    const t = text.trim();
    if (HEX.test(t)) onChange(expand(t));
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Pipette className="h-3.5 w-3.5 text-muted-foreground" />
          Color principal
        </label>
        <p className="text-[11px] text-muted-foreground mt-1">
          Es el color de tu marca en el chat. Elige uno de los sugeridos o escribe el código de tu color corporativo. La vista previa de la derecha cambia al instante.
        </p>
      </div>

      <div>
        <p className="text-[11px] font-medium text-foreground mb-2">1. Elige un color sugerido</p>
        <div className="grid grid-cols-4 gap-2">
          {PRESETS.map((p) => {
            const selected = p.value === safeValue;
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => onChange(p.value)}
                aria-pressed={selected}
                title={p.name + " (" + p.value + ")"}
                className={`flex flex-col items-center gap-1 rounded-lg border p-2 transition-colors ${selected ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-border hover:bg-muted"}`}
              >
                <span className="h-7 w-7 rounded-full flex items-center justify-center border border-black/10" style={{ backgroundColor: p.value }}>
                  {selected && <Check className="h-3.5 w-3.5 text-white" />}
                </span>
                <span className="text-[10px] text-muted-foreground leading-tight text-center">{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[11px] font-medium text-foreground mb-2">2. O usa el color exacto de tu marca</p>
        <div className="flex items-center gap-3">
          <label className="relative h-9 w-9 shrink-0 cursor-pointer" title="Abrir selector de color">
            <span className="block h-9 w-9 rounded-lg border border-border" style={{ backgroundColor: safeValue }} />
            <input
              type="color"
              value={safeValue}
              onChange={(e) => onChange(e.target.value)}
              aria-label="Abrir selector de color"
              className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
            />
          </label>
          <input
            type="text"
            value={draft}
            onChange={(e) => commit(e.target.value)}
            onBlur={() => setDraft(value)}
            placeholder="#1e3a5f"
            maxLength={7}
            aria-label="Código del color en hexadecimal"
            aria-invalid={!draftValid}
            className={`${inputClass} flex-1 font-mono ${draftValid ? "" : "border-red-400 focus:border-red-400"}`}
          />
        </div>
        <p className={`text-[11px] mt-1.5 ${draftValid ? "text-muted-foreground" : "text-red-600"}`}>
          {draftValid
            ? presetName
              ? "Color seleccionado: " + presetName + "."
              : "Escribe el código hexadecimal de tu marca, por ejemplo #1e3a5f. Si lo tienes en el manual de marca, cópialo tal cual."
            : "El código debe empezar con # y tener 3 o 6 caracteres (0-9 y a-f), por ejemplo #1e3a5f."}
        </p>
      </div>

      <div
        className={`flex gap-2.5 rounded-xl border p-3 ${
          readable ? "border-green-200 bg-green-50 dark:border-green-500/25 dark:bg-green-500/10" : "border-amber-200 bg-amber-50 dark:border-amber-500/25 dark:bg-amber-500/10"
        }`}
      >
        {readable ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-green-600" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />}
        <div className={`text-xs ${readable ? "text-green-800 dark:text-green-200" : "text-amber-800 dark:text-amber-200"}`}>
          <p className="font-semibold mb-0.5">{readable ? "Se lee bien" : "Cuidado: puede costar leer el texto"}</p>
          <p>
            {readable
              ? "El texto blanco sobre este color es legible."
              : "El texto del chat es blanco. Sobre un color tan claro casi no se ve. Elige uno más oscuro."}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border p-3">
        <p className="text-[11px] font-semibold text-foreground mb-2">Dónde se aplica este color</p>
        <ul className="space-y-2">
          {AFFECTS.map(({ Icon, label, desc }) => (
            <li key={label} className="flex items-start gap-2.5">
              <span className="h-6 w-6 rounded-md flex items-center justify-center shrink-0" style={{ backgroundColor: safeValue }}>
                <Icon className="h-3.5 w-3.5 text-white" />
              </span>
              <span className="text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground">{label}. </span>
                {desc}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
