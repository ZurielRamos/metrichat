import { Mic, Volume2 } from "lucide-react";
import { FieldBlock } from "../wizard/guide";

const CALL_VOICES = ["Mariana", "Penelope", "Conchita", "Mia", "Lucia", "Enrique", "Miguel"];

/** Voz con la que se realizan las llamadas automáticas. */
export function CallVoiceField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <FieldBlock Icon={Mic} label="Voz de las llamadas" hint="Es la voz que lee el mensaje a tus contactos cuando contestan. Podrás cambiarla más adelante.">
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {CALL_VOICES.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            aria-pressed={value === v}
            className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border transition-colors ${value === v ? "border-purple-500 bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300" : "border-border text-muted-foreground hover:bg-muted"}`}
          >
            <Volume2 className="h-3.5 w-3.5" />
            {v}
          </button>
        ))}
      </div>
    </FieldBlock>
  );
}
