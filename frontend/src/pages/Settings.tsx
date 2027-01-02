import { useParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { GeneralCard } from "@/components/settings/GeneralCard";
import { motion } from "framer-motion";
import { TeamCard } from "@/components/settings/TeamCard";
import { IntegrationsCard } from "@/components/settings/IntegrationsCard";
import { TrackingConfigCard } from "@/components/settings/TrackingConfigCard";
import { AdPlatformsCard } from "@/components/settings/AdPlatformsCard";
import { ActivityCard } from "@/components/settings/ActivityCard";

export function Settings() {
  const { slug } = useParams();
  const { user } = useAuth();
  const currentTenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Configuración</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Configuraciones generales de {currentTenant?.tenant.name ?? "la cuenta"}
            </p>
          </div>
        </div>
      </div>
      {/* Content */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' }} className="flex-1 min-h-0 overflow-auto py-4">
        <div className="max-w-3xl space-y-6">
          <GeneralCard />
          <TeamCard />
          <TrackingConfigCard />
          <AdPlatformsCard />
          <IntegrationsCard />
          <ActivityCard />
        </div>
      </motion.div>
    </div>
  );
}
