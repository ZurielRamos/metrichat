import { Navigate, useParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { NewInbox } from "@/pages/NewInbox";
import { channelBySegment } from "./registry";

/** Ruta `/canales/nuevo/:channel`: muestra el flujo de creación propio del canal. */
export function NewChannelWizard() {
  const { slug = "", channel: segment = "" } = useParams();
  const { user } = useAuth();
  const tenantId = user?.tenantRoles.find((tr) => tr.tenant.slug === slug)?.tenantId ?? "";
  const def = channelBySegment(segment);

  if (!def) return <Navigate to={`/${slug}/comunicaciones/canales/nuevo`} replace />;
  if (def.Wizard) return <def.Wizard slug={slug} tenantId={tenantId} />;
  // Canales que aún no tienen flujo propio.
  return <NewInbox channel={def.key} />;
}
