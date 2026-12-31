import { Megaphone } from "lucide-react";
import { EmptyPanel } from "@/components/ui/empty-panel";

export function CampanaEmpty() {
  return <EmptyPanel icon={Megaphone} title="Elige una campaña" description="Selecciona una campaña de la lista o crea una nueva para empezar." />;
}
