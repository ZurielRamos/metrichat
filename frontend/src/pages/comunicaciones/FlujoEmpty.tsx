import { Workflow } from "lucide-react";
import { EmptyPanel } from "@/components/ui/empty-panel";

export function FlujoEmpty() {
  return (
    <EmptyPanel
      icon={Workflow}
      title="Elige un flujo"
      description="O crea uno nuevo para responder automáticamente con mensajes y botones en WhatsApp, Messenger, Instagram y el chat web."
    />
  );
}
