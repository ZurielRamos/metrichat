import { MessageSquare } from "lucide-react";
import { EmptyPanel } from "@/components/ui/empty-panel";

export function ChatEmpty() {
  return <EmptyPanel icon={MessageSquare} title="Elige una conversación" description="Selecciona un chat de la lista para ver los mensajes y responder." />;
}
