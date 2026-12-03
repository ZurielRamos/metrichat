import { Tag } from "lucide-react";
import { inputClass } from "@/components/form-ui";
import { FieldBlock } from "./guide";

export function NameField({ value, onChange, placeholder, example }: { value: string; onChange: (v: string) => void; placeholder: string; example: string }) {
  return (
    <FieldBlock Icon={Tag} label="Nombre del canal" hint="Es un nombre interno para reconocer el canal en tu cuenta. Tus contactos no lo ven." example={example}>
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={inputClass} autoFocus />
    </FieldBlock>
  );
}
