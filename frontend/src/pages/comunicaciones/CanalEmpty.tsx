import { Radio } from "lucide-react";
import { EmptyPanel } from "@/components/ui/empty-panel";

export function CanalEmpty() {
  return <EmptyPanel icon={Radio} title="Elige un canal" description="O crea uno nuevo para conectar un proveedor de comunicación." />;
}
