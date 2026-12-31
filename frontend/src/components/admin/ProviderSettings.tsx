import { useEffect, useState } from "react";
import { CheckCircle2, Info, Loader2, Mail, MessageSquare, Phone, Plug, Smartphone, XCircle } from "lucide-react";
import { api } from "@/services/api";
import { Pill, SectionCard } from "@/components/ui/module-ui";
import { cn } from "@/lib/utils";

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

const MetaIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z" />
  </svg>
);

const OpenRouterIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 512 512" fill="currentColor" className={className}>
    <path fillRule="evenodd" clipRule="evenodd" d="M358.485 41.75l154.027 87.573v1.856l-155.605 86.634.362-45.162-17.514-.64c-22.592-.598-34.368.042-48.384 2.346-22.699 3.734-43.478 12.31-67.136 28.843l-46.208 32.107c-6.059 4.16-10.56 7.168-14.507 9.706l-10.987 6.87-8.469 4.992 8.213 4.906 11.307 7.211c10.155 6.699 24.96 16.981 57.621 39.808 23.68 16.533 44.438 25.109 67.136 28.843l6.4.96c14.806 1.941 29.334 2.005 60.267.704l.469-46.059 154.027 87.573v1.856l-155.605 86.656.298-39.722-13.546.469c-29.568.896-45.59.043-66.944-3.456-36.139-5.973-69.547-19.755-104.128-43.925l-46.038-32a467.072 467.072 0 00-16.106-10.624l-9.963-5.974c-5.38-3.1-10.785-6.157-16.213-9.173C62.037 314.24 12.01 301.141 0 301.141v-90.197l2.987.085c12.032-.149 62.08-13.269 81.258-23.978l21.675-12.374 9.344-5.845c9.131-5.973 22.869-15.488 57.301-39.531 34.582-24.17 67.968-37.973 104.128-43.925 24.576-4.053 42.112-4.544 81.366-2.944l.426-40.683z" />
  </svg>
);

interface ProviderStatus {
  channel: string;
  provider: string;
  name: string;
  configured: boolean;
  keys: { key: string; label: string; set: boolean }[];
}

const CHANNELS: Record<string, { icon: any; tint: string; description: string }> = {
  sms: { icon: Smartphone, tint: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400", description: "Envío de SMS masivo y transaccional" },
  llamada: { icon: Phone, tint: "bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400", description: "Llamadas automáticas e IVR" },
  email_transaccional: { icon: Mail, tint: "bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400", description: "Email transaccional y de campañas" },
  whatsapp: { icon: MetaIcon, tint: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400", description: "WhatsApp, Messenger e Instagram" },
  ai: { icon: OpenRouterIcon, tint: "bg-muted text-foreground", description: "Modelos de lenguaje (LLM) para la IA de los flujos" },
  evolution: { icon: WhatsAppIcon, tint: "bg-green-50 text-green-600 dark:bg-green-500/15 dark:text-green-400", description: "WhatsApp mediante QR (Evolution API)" },
};

/**
 * Estado de los proveedores de comunicación de la plataforma (SMS, llamadas, email, Meta, IA,
 * Evolution). Solo lectura: las credenciales viven en las variables de entorno del servidor.
 */
export function ProviderSettings() {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<ProviderStatus[]>("/providers/status")
      .then(({ data }) => setProviders(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  const configured = providers.filter((p) => p.configured).length;

  return (
    <div className="space-y-6">
      <SectionCard
        icon={Plug}
        title="Proveedores"
        description="Servicios externos con los que la plataforma envía mensajes, llamadas, emails y usa IA."
        action={
          <Pill tone={configured === providers.length ? "success" : "warning"} icon={configured === providers.length ? CheckCircle2 : XCircle}>
            {configured} de {providers.length} configurados
          </Pill>
        }
      >
        <ul className="grid gap-3 xl:grid-cols-2">
          {providers.map((p) => {
            const info = CHANNELS[p.channel] ?? { icon: MessageSquare, tint: "bg-muted text-muted-foreground", description: `Proveedor: ${p.provider}` };
            const Icon = info.icon;
            const missing = p.keys.filter((k) => !k.set).length;
            return (
              <li key={p.channel} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", info.tint)}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-foreground">{p.name}</h4>
                      {p.configured ? (
                        <Pill tone="success" icon={CheckCircle2}>Configurado</Pill>
                      ) : (
                        <Pill tone="danger" icon={XCircle}>{missing === 1 ? "Falta 1 dato" : `Faltan ${missing} datos`}</Pill>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{info.description}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {p.keys.map((k) => (
                    <Pill key={k.key} tone={k.set ? "neutral" : "danger"} icon={k.set ? CheckCircle2 : XCircle} className={k.set ? "text-foreground/80" : undefined}>
                      {k.label}
                    </Pill>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </SectionCard>

      <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-bold">¿Cómo se configuran?</p>
          <p className="mt-0.5 opacity-90">
            Las credenciales van en las variables de entorno del servidor (<code className="rounded bg-white/60 px-1 dark:bg-white/10">.env</code>), no en la base de datos.
            Así no quedan expuestas y cada entorno (desarrollo, pruebas, producción) tiene las suyas. Después de cambiarlas hay que reiniciar el backend.
          </p>
        </div>
      </div>
    </div>
  );
}
