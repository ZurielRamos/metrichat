import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { HEADER_BG } from "@/lib/backgrounds";
import { CHANNELS } from "./registry";

/** Paso previo a la creación: elegir el tipo de canal. Cada tipo tiene su propio flujo. */
export function NewChannel() {
  const { slug } = useParams();
  const navigate = useNavigate();
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-5 pt-3 pb-3 shrink-0 rounded-b-2xl" style={{ backgroundImage: HEADER_BG, backgroundSize: "cover", backgroundPosition: "center" }}>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(`/${slug}/comunicaciones/canales`)} aria-label="Volver a canales" className="p-1.5 rounded-lg hover:bg-white/10 text-white transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-white">Nuevo canal</h1>
            <p className="text-brand-300 mt-0.5 text-sm">Conecta un canal de comunicación</p>
          </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-8">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-lg font-semibold text-foreground mb-1">Elige un canal</h2>
          <p className="text-sm text-muted-foreground mb-5">Cada canal tiene su propio proceso de configuración</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {CHANNELS.map(({ key, segment, label, description, Icon, color, bg }) => (
              <button
                key={key}
                onClick={() => navigate(`/${slug}/comunicaciones/canales/nuevo/${segment}`)}
                className="p-5 rounded-xl border-2 border-border text-left transition-all hover:border-brand-300 hover:shadow-md"
              >
                <div className={`h-10 w-10 rounded-lg flex items-center justify-center mb-3 ${bg}`}>
                  <Icon className={`h-5 w-5 ${color}`} />
                </div>
                <p className="text-sm font-semibold text-foreground">{label}</p>
                <p className="text-xs text-muted-foreground mt-1">{description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
