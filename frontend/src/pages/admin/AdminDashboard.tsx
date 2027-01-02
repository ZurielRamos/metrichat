import { Users, ShieldCheck, Building2, TrendingUp } from "lucide-react";
import { motion } from "framer-motion";
import { StatTile } from "@/components/ui/module-ui";

export function AdminDashboard() {
  const statCards = [
    { label: "Total Cuentas", value: "0", icon: Users },
    { label: "Usuarios Activos", value: "0", icon: Building2 },
    { label: "Staff", value: "0", icon: ShieldCheck },
    { label: "Actividad Hoy", value: "0", icon: TrendingUp },
  ];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Panel de Administración</h1>
        <p className="mt-1 text-sm text-muted-foreground">Gestiona cuentas de usuarios y staff desde aquí</p>
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {statCards.map((stat) => (
            <StatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} />
          ))}
        </div>
      </div>
      {/* Light section */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' }}
        className="py-4 flex-1 min-h-0 overflow-auto"
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Overview */}
          <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-extrabold tracking-tight text-foreground mb-4">
              Resumen General
            </h2>
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="h-14 w-14 rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400 flex items-center justify-center mb-3">
                <TrendingUp className="h-7 w-7" />
              </div>
              <p className="text-foreground text-sm font-bold">
                Panel de administración superior
              </p>
              <p className="text-muted-foreground text-xs mt-1">
                Gestiona cuentas de usuarios y staff desde aquí
              </p>
            </div>
          </div>

          {/* Recent Activity */}
          <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
            <h2 className="text-lg font-extrabold tracking-tight text-foreground mb-4">
              Actividad Reciente
            </h2>
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="h-14 w-14 rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400 flex items-center justify-center mb-3">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <p className="text-muted-foreground text-sm">
                No hay actividad reciente
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
