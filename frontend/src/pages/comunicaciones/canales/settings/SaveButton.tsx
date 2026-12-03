import { CheckCircle2, Loader2, Save } from "lucide-react";
import { primaryButton } from "@/components/form-ui";

export function SaveButton({ saving, saved, disabled, onClick, label = "Guardar" }: { saving: boolean; saved: boolean; disabled?: boolean; onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={saving || disabled} className={primaryButton}>
      {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : saved ? <CheckCircle2 className="h-3 w-3" /> : <Save className="h-3 w-3" />}
      {saved ? "Guardado" : label}
    </button>
  );
}
