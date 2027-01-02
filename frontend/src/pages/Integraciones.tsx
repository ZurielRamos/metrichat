import { useParams } from "react-router-dom";
import { Globe, Database, Webhook, Key, ShoppingCart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Pill } from "@/components/ui/module-ui";

const INTEGRATIONS = [
  {
    id: "webhooks",
    name: "Webhooks",
    description: "Recibe notificaciones en tiempo real cuando ocurren eventos en tu cuenta",
    icon: Webhook,
    status: "active",
  },
  {
    id: "api",
    name: "API REST",
    description: "Conecta aplicaciones externas mediante nuestra API",
    icon: Key,
    status: "active",
  },
  {
    id: "woocommerce",
    name: "WordPress / WooCommerce",
    description: "Conecta tu tienda WooCommerce para rastrear conversiones y enviar notificaciones automáticas",
    icon: ShoppingCart,
    status: "active",
  },
  {
    id: "crm",
    name: "CRM Externo",
    description: "Sincroniza contactos con HubSpot, Salesforce u otros CRMs",
    icon: Database,
    status: "soon",
  },
  {
    id: "ecommerce",
    name: "E-commerce (otros)",
    description: "Conecta Shopify, PrestaShop u otras plataformas",
    icon: Globe,
    status: "soon",
  },
];

export function Integraciones() {
  const { slug } = useParams();
  const navigate = useNavigate();
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Integraciones</h1>
            <p className="mt-1 text-sm text-muted-foreground">Conecta herramientas externas a tu cuenta</p>
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {INTEGRATIONS.map((integration) => {
            const Icon = integration.icon;
            const isClickable = integration.status === "active";
            return (
              <div
                key={integration.id}
                onClick={isClickable ? () => {
                  if (integration.id === "api") {
                    window.open("/api-reference", "_blank");
                  } else {
                    navigate(`/${slug}/integraciones/${integration.id}`);
                  }
                } : undefined}
                className={`rounded-3xl border border-border bg-card p-6 shadow-sm transition ${isClickable ? "cursor-pointer hover:border-brand-300 hover:shadow-md" : ""}`}
              >
                <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold tracking-tight text-foreground">{integration.name}</h3>
                      {integration.status === "soon" && <Pill tone="neutral">Próximamente</Pill>}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{integration.description}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-6 rounded-3xl border border-border bg-muted p-6">
          <h3 className="mb-1 text-sm font-bold text-foreground">¿Necesitas una integración específica?</h3>
          <p className="text-sm text-muted-foreground">Contáctanos para discutir integraciones personalizadas con tus herramientas actuales.</p>
        </div>
      </div>
    </div>
  );
}
