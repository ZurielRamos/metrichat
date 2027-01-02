import { motion } from "framer-motion";
import { ShieldCheck, Users } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { PeopleDirectory } from "@/components/admin/users/PeopleDirectory";
import { PlatformTeam } from "@/components/admin/users/PlatformTeam";
import { TabBar } from "@/components/ui/module-ui";
import { canPlatform } from "@/lib/platform";

/**
 * Usuarios: el directorio de personas de las cuentas y, aparte, el equipo de la plataforma.
 * La pestaña vive en la URL (?tab=equipo) para poder compartir el enlace y volver atrás.
 */
export function AdminUsers() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const canTeam = canPlatform(user, "platform.roles.manage");
  const tab = canTeam && params.get("tab") === "equipo" ? "equipo" : "personas";

  const changeTab = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === "equipo") next.set("tab", "equipo");
    else next.delete("tab");
    setParams(next, { replace: true });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-1 pb-2 pt-4">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Usuarios</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {tab === "equipo"
            ? "Quienes operan la plataforma. No pertenecen a ninguna cuenta y entran a ellas como soporte."
            : "Las personas que usan las cuentas de clientes. Cada cuenta gestiona a su gente; aquí se consulta y se da soporte."}
        </p>
      </div>
      {canTeam && (
        <TabBar
          className="border-b-0 px-1"
          active={tab}
          onChange={changeTab}
          tabs={[
            { key: "personas", label: "Personas", icon: Users },
            { key: "equipo", label: "Equipo de la plataforma", icon: ShieldCheck },
          ]}
        />
      )}
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="min-h-0 flex-1 overflow-auto py-4"
      >
        {tab === "equipo" ? <PlatformTeam /> : <PeopleDirectory />}
      </motion.div>
    </div>
  );
}
