import { FileText } from "lucide-react";
import { EmptyPanel } from "@/components/ui/empty-panel";

export function PlantillaEmpty() {
  return <EmptyPanel icon={FileText} title="Elige una plantilla" description="O crea una nueva para usarla en tus campañas." />;
}
