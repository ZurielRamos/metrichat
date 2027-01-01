import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Building2, Check, LifeBuoy, Lock, ShieldCheck, X } from "lucide-react";
import { TWO_FACTOR_SETUP_PATH, useAuth } from "@/context/AuthContext";
import { Pill, SectionCard, btnGhost, btnSecondary } from "@/components/ui/module-ui";
import {
  PLATFORM_PERMISSION_LABELS,
  PLATFORM_ROLE_DESCRIPTIONS,
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLE_PERMISSIONS,
  PLATFORM_STEP_UP_PERMISSIONS,
  canPlatform,
  type PlatformPermission,
} from "@/lib/platform";
import { tenantRoleLabel } from "@/lib/tenantRoles";

const ALL_PERMISSIONS = Object.keys(PLATFORM_PERMISSION_LABELS) as PlatformPermission[];

/** Rol de plataforma: qué incluye y qué está bloqueado hasta activar la verificación en dos pasos. */
export function PlatformRoleCard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const role = user?.platformRole;
  if (!role) return null;
  const included = PLATFORM_ROLE_PERMISSIONS[role];
  const blocked = included.filter((p) => !canPlatform(user, p) && PLATFORM_STEP_UP_PERMISSIONS.includes(p));
  const notIncluded = ALL_PERMISSIONS.filter((p) => !included.includes(p));

  return (
    <SectionCard
      icon={ShieldCheck}
      title="Tu rol en la plataforma"
      description="Lo define un owner de la plataforma. Cualquier cambio queda en el registro de auditoría."
      action={<Pill tone="brand">{PLATFORM_ROLE_LABELS[role]}</Pill>}
    >
      <p className="text-sm text-foreground">{PLATFORM_ROLE_DESCRIPTIONS[role]}.</p>
      <ul className="mt-4 space-y-2">
        {included.map((p) => {
          const isBlocked = blocked.includes(p);
          return (
            <li key={p} className="flex items-start gap-2.5 text-sm">
              {isBlocked ? (
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              ) : (
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
              )}
              <span className={isBlocked ? "text-muted-foreground" : "text-foreground"}>
                {PLATFORM_PERMISSION_LABELS[p]}
                {isBlocked && <span className="ml-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">· requiere la verificación en dos pasos</span>}
              </span>
            </li>
          );
        })}
        {notIncluded.map((p) => (
          <li key={p} className="flex items-start gap-2.5 text-sm text-muted-foreground/70">
            <X className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{PLATFORM_PERMISSION_LABELS[p]}</span>
          </li>
        ))}
      </ul>
      {blocked.length > 0 && (
        <button type="button" className={`${btnGhost} mt-4`} onClick={() => navigate(TWO_FACTOR_SETUP_PATH)}>
          Activar la verificación para desbloquearlos <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </SectionCard>
  );
}

/** Acceso del equipo de la plataforma a las cuentas de clientes (como soporte, sin asignación). */
export function SupportAccessCard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const role = user?.platformRole;
  const roleHasSupport = !!role && PLATFORM_ROLE_PERMISSIONS[role].includes("tenants.support");
  const canSupport = canPlatform(user, "tenants.support");
  const supportAccounts = user?.tenantRoles.filter((tr) => tr.virtual) ?? [];
  const own = user?.tenantRoles.filter((tr) => !tr.virtual) ?? [];

  return (
    <SectionCard icon={LifeBuoy} title="Acceso a cuentas de clientes" description="Como parte del equipo de la plataforma no necesitas que te inviten a cada cuenta.">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/30 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {canSupport
              ? `Entras como soporte a ${supportAccounts.length.toLocaleString("es-CO")} ${supportAccounts.length === 1 ? "cuenta" : "cuentas"}`
              : roleHasSupport
                ? "Bloqueado hasta activar la verificación en dos pasos"
                : "Tu rol no entra a las cuentas de clientes"}
          </p>
          <p className="text-xs text-muted-foreground">
            {canSupport
              ? "Lo que hagas dentro de una cuenta queda en su registro de actividad, visible para sus administradores."
              : roleHasSupport
                ? "Es una acción crítica: protege los datos de los clientes."
                : "Puedes consultarlas desde el panel de administración."}
          </p>
        </div>
        {canSupport || !roleHasSupport ? (
          <button type="button" className={btnSecondary} onClick={() => navigate("/admin/accounts")}>
            <Building2 className="h-4 w-4" /> Ver cuentas
          </button>
        ) : (
          <button type="button" className={btnSecondary} onClick={() => navigate(TWO_FACTOR_SETUP_PATH)}>
            <ShieldCheck className="h-4 w-4" /> Activar
          </button>
        )}
      </div>
      {own.length > 0 && (
        <>
          <p className="mb-2 mt-5 text-xs font-bold uppercase tracking-wide text-muted-foreground">Cuentas a las que perteneces</p>
          <AccountList accounts={own} />
        </>
      )}
    </SectionCard>
  );
}

type Membership = NonNullable<ReturnType<typeof useAuth>["user"]>["tenantRoles"][number];

function AccountList({ accounts }: { accounts: Membership[] }) {
  const navigate = useNavigate();
  const { slug } = useParams();
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {accounts.map((tr) => {
        const current = tr.tenant.slug === slug;
        return (
          <li key={tr.tenantId} className="flex items-center gap-3 px-4 py-3">
            {tr.tenant.iconPath ? (
              <img src={tr.tenant.iconPath.startsWith("http") ? tr.tenant.iconPath : `/${tr.tenant.iconPath}`} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-700/30 dark:text-brand-100">
                {tr.tenant.name.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                <span className="truncate">{tr.tenant.name}</span>
                {current && <Pill tone="brand">Actual</Pill>}
                {tr.tenant.planStatus === "trial" && <Pill tone="info">Prueba</Pill>}
                {tr.tenant.planStatus === "expired" && <Pill tone="warning">Vencida</Pill>}
              </p>
              <p className="text-xs text-muted-foreground">{tenantRoleLabel(tr.role)}</p>
            </div>
            {!current && (
              <button type="button" className={btnGhost} onClick={() => navigate(`/${tr.tenant.slug}`)}>
                Abrir <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Cuentas a las que pertenece un usuario de cuentas, con su rol en cada una. */
export function AccountsCard() {
  const { user } = useAuth();
  const own = user?.tenantRoles.filter((tr) => !tr.virtual) ?? [];
  return (
    <SectionCard icon={Building2} title="Tus cuentas" description="Las organizaciones a las que perteneces y tu rol en cada una. Los roles los asigna el propietario o un administrador de la cuenta.">
      {own.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aún no perteneces a ninguna cuenta.</p>
      ) : (
        <AccountList accounts={own} />
      )}
    </SectionCard>
  );
}
