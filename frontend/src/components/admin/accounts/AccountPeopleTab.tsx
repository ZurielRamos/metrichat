import { useNavigate } from "react-router-dom";
import { Clock, Info, Users } from "lucide-react";
import { Pill } from "@/components/ui/module-ui";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { relative } from "@/services/people";
import type { AccountOverview } from "@/services/accounts";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; tone: "success" | "warning" | "neutral" }> = {
  active: { label: "Activa", tone: "success" },
  pending: { label: "Invitación pendiente", tone: "warning" },
};

/** Gente de la cuenta. Se gestiona dentro de la cuenta (invitaciones y roles); aquí se consulta. */
export function AccountPeopleTab({ account, supportAction }: { account: AccountOverview; supportAction?: React.ReactNode }) {
  const navigate = useNavigate();
  const pct = Math.min(100, Math.round((account.seatsUsed / Math.max(1, account.maxAgents)) * 100));
  const full = account.seatsUsed >= account.maxAgents;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Cupo de usuarios</p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight text-foreground">
              {account.seatsUsed} <span className="text-base font-semibold text-muted-foreground">de {account.maxAgents}</span>
            </p>
          </div>
          {full && <Pill tone="warning">Cupo lleno</Pill>}
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Uso del cupo">
          <div className={cn("h-full rounded-full transition-all", full ? "bg-amber-500" : "bg-brand-600")} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Cuentan las personas activas y las invitadas. El soporte de la plataforma no ocupa cupo.</p>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        {account.members.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
              <Users className="h-5 w-5" />
            </span>
            <p className="mt-3 text-sm font-bold text-foreground">La cuenta no tiene personas</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3">Persona</th>
                  <th className="px-5 py-3">Rol</th>
                  <th className="px-5 py-3">Último ingreso</th>
                  <th className="px-5 py-3">Estado</th>
                </tr>
              </thead>
              <tbody>
                {account.members.map((m) => {
                  const st = STATUS[m.status] ?? { label: m.status, tone: "neutral" as const };
                  const clickable = !m.isPlatform;
                  return (
                    <tr
                      key={m.id}
                      onClick={clickable ? () => navigate(`/admin/users/${m.id}`) : undefined}
                      className={cn("border-b border-border last:border-0", clickable && "cursor-pointer transition-colors hover:bg-muted/40")}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100", !m.isActive && "opacity-50")}>
                            {m.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{m.name}</p>
                            <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <Pill tone={m.role === "owner" ? "brand" : "neutral"}>{tenantRoleLabel(m.role)}</Pill>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Clock className="h-3.5 w-3.5" /> {relative(m.lastLoginAt)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          <Pill tone={st.tone}>{st.label}</Pill>
                          {!m.isActive && <Pill tone="danger">Usuario inhabilitado</Pill>}
                          {m.needsPasswordSetup && m.status === "active" && <Pill tone="warning">Sin contraseña</Pill>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">
        <p className="flex min-w-0 flex-1 gap-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
          <span>
            Invitar, cambiar roles o retirar personas se hace dentro de la cuenta, con su flujo de invitaciones y el cupo del plan. Abre una persona para ver su ficha y
            las acciones de soporte (enlace para restablecer, reenviar acceso, inhabilitar).
          </span>
        </p>
        {supportAction}
      </div>
    </div>
  );
}
