import { useNavigate, useParams } from "react-router-dom";
import { Pill } from "@/components/ui/module-ui";
import { Puzzle, Webhook, Key, Database, Globe, ChevronRight, ShoppingCart } from "lucide-react";

const INTEGRATIONS = [
  {
    id: "webhooks",
    name: "Webhooks",
    description: "Recibe notificaciones en tiempo real cuando ocurren eventos",
    icon: Webhook,
    color: "text-purple-600 dark:text-purple-300",
    bg: "bg-purple-50 dark:bg-purple-500/15",
    status: "active",
  },
  {
    id: "api",
    name: "API REST",
    description: "Conecta aplicaciones externas mediante nuestra API",
    icon: Key,
    color: "text-blue-600 dark:text-blue-300",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    status: "active",
  },
  {
    id: "woocommerce",
    name: "WordPress / WooCommerce",
    description: "Rastrea conversiones y envía notificaciones desde tu tienda",
    icon: ShoppingCart,
    color: "text-purple-700 dark:text-purple-300",
    bg: "bg-purple-50 dark:bg-purple-500/15",
    status: "active",
  },
  {
    id: "crm",
    name: "CRM Externo",
    description: "Sincroniza contactos con HubSpot, Salesforce u otros",
    icon: Database,
    color: "text-green-600 dark:text-green-300",
    bg: "bg-green-50 dark:bg-green-500/15",
    status: "soon",
  },
  {
    id: "ecommerce",
    name: "E-commerce (otros)",
    description: "Conecta Shopify, PrestaShop u otras plataformas",
    icon: Globe,
    color: "text-orange-600 dark:text-orange-300",
    bg: "bg-orange-50 dark:bg-orange-500/15",
    status: "soon",
  },
];

export function IntegrationsCard() {
  const { slug } = useParams();
  const navigate = useNavigate();

  return (
    <div className="bg-card rounded-3xl border border-border shadow-sm overflow-hidden">
      <div className="px-6 pt-6 pb-4 flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
          <Puzzle className="h-4 w-4" />
        </span>
        <h2 className="text-base font-extrabold tracking-tight text-foreground">Integraciones</h2>
      </div>
      <div className="divide-y divide-border border-t border-border">
        {INTEGRATIONS.map((integration) => {
          const Icon = integration.icon;
          const isClickable = integration.status === "active";
          return (
            <button
              key={integration.id}
              disabled={!isClickable}
              onClick={() => {
                if (integration.id === "api") {
                  window.open("/api-reference", "_blank");
                } else {
                  navigate(`/${slug}/integraciones/${integration.id}`);
                }
              }}
              className={`w-full flex items-center gap-3 px-6 py-3.5 text-left transition-colors ${
                isClickable ? "hover:bg-muted cursor-pointer" : "opacity-60 cursor-default"
              }`}
            >
              <div className={`h-9 w-9 rounded-xl ${integration.bg} flex items-center justify-center shrink-0`}>
                <Icon className={`h-4 w-4 ${integration.color}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">{integration.name}</p>
                  {integration.status === "soon" && (
                    <Pill>Próximamente</Pill>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">{integration.description}</p>
              </div>
              {isClickable && <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
