import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Activity, ArrowLeft, Coins, LayoutDashboard, Loader2, LogIn, Power, Settings, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { ReasonDialog } from "@/components/admin/users/ReasonDialog";
import { useSupportEntry } from "@/components/admin/accounts/useSupportEntry";
import { AccountSummaryTab } from "@/components/admin/accounts/AccountSummaryTab";
import { AccountPeopleTab } from "@/components/admin/accounts/AccountPeopleTab";
import { AccountPlanTab } from "@/components/admin/accounts/AccountPlanTab";
import { AccountSettingsTab } from "@/components/admin/accounts/AccountSettingsTab";
import { AccountActivityTab } from "@/components/admin/accounts/AccountActivityTab";
import { Pill, TabBar, btnPrimary, btnSecondary, type TabDef } from "@/components/ui/module-ui";
import { canPlatform } from "@/lib/platform";
import { accounts, commercialStatus, type AccountOverview } from "@/services/accounts";
import { apiErrorText } from "@/services/people";
import { AccountIcon } from "@/components/admin/accounts/AccountIcon";
import { cn } from "@/lib/utils";

type TabKey = "resumen" | "personas" | "plan" | "configuracion" | "actividad";

/**
 * Ficha de una cuenta: resumen de uso, personas, plan y créditos, configuración y actividad.
 * La pestaña vive en la URL (?tab=...). Quien solo consulta no ve la configuración ni las acciones.
 */
export function AdminAccountDetail() {
  const { tenantId = "" } = useParams<{ tenantId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = canPlatform(user, "tenants.manage");
  const support = useSupportEntry();
  const [params, setParams] = useSearchParams();
  const [account, setAccount] = useState<AccountOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toggle, setToggle] = useState(false);

  const tabs: TabDef[] = [
    { key: "resumen", label: "Resumen", icon: LayoutDashboard },
    { key: "personas", label: "Personas", icon: Users },
    { key: "plan", label: "Plan y créditos", icon: Coins },
    ...(canManage ? [{ key: "configuracion", label: "Configuración", icon: Settings }] : []),
    { key: "actividad", label: "Actividad", icon: Activity },
  ];
  const requested = params.get("tab") as TabKey | null;
  const tab: TabKey = requested && tabs.some((t) => t.key === requested) ? requested : "resumen";
  const changeTab = (key: string) => {
    const next = new URLSearchParams(params);
    if (key === "resumen") next.delete("tab");
    else next.set("tab", key);
    setParams(next, { replace: true });
  };

  const load = useCallback(
    () =>
      accounts
        .overview(tenantId)
        .then((a) => {
          setAccount(a);
          setError(null);
        })
        .catch((err) => setError(apiErrorText(err, "No se pudo cargar la cuenta"))),
    [tenantId],
  );
  useEffect(() => {
    setAccount(null);
    load();
  }, [load]);

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm font-bold text-foreground">{error}</p>
        <button type="button" className={btnSecondary} onClick={() => navigate("/admin/accounts")}>
          <ArrowLeft className="h-4 w-4" /> Volver a Cuentas
        </button>
      </div>
    );
  }
  if (!account) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  const cs = commercialStatus(account);
  const blocked = support.blockedReason(account);
  const enterButton = support.visible ? (
    <button type="button" className={btnPrimary} onClick={() => support.start(account)} disabled={!!blocked} title={blocked ?? undefined}>
      <LogIn className="h-4 w-4" /> Ir a la cuenta
    </button>
  ) : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4">
        <Link to="/admin/accounts" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Cuentas
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <AccountIcon account={account} size="lg" />
            <div className="min-w-0">
              <h1 className="truncate text-3xl font-extrabold tracking-tight text-foreground">{account.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">/{account.slug}</span>
                <Pill tone={account.isActive ? "success" : "danger"}>{account.isActive ? "Activa" : "Inhabilitada"}</Pill>
                <Pill tone={cs.tone}>{cs.label}</Pill>
                {account.isDev && <Pill tone="info">Desarrollo</Pill>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <button type="button" onClick={() => setToggle(true)} className={cn(btnSecondary, account.isActive && "text-red-600 hover:text-red-700 dark:text-red-400")}>
                <Power className="h-4 w-4" /> {account.isActive ? "Inhabilitar" : "Reactivar"}
              </button>
            )}
            {enterButton}
          </div>
        </div>
        {!account.isActive && (
          <p className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
            La cuenta está inhabilitada: ni su gente ni el soporte pueden entrar hasta que se reactive.
          </p>
        )}
        <TabBar className="mt-2 border-b-0 px-0" tabs={tabs} active={tab} onChange={changeTab} />
      </div>

      <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }} className="min-h-0 flex-1 overflow-auto pb-6 pt-2">
        {tab === "resumen" && <AccountSummaryTab account={account} />}
        {tab === "personas" && <AccountPeopleTab account={account} supportAction={enterButton} />}
        {tab === "plan" && <AccountPlanTab account={account} canManage={canManage} onChanged={load} />}
        {tab === "configuracion" && canManage && <AccountSettingsTab account={account} onChanged={load} onToggleActive={() => setToggle(true)} />}
        {tab === "actividad" && <AccountActivityTab tenantId={account.id} />}
      </motion.div>

      <ReasonDialog
        open={toggle}
        danger={account.isActive}
        title={account.isActive ? `Inhabilitar ${account.name}` : `Reactivar ${account.name}`}
        description={
          account.isActive
            ? "Nadie podrá entrar a la cuenta (ni su gente ni soporte) hasta que la reactives. Sus datos, canales y créditos se conservan."
            : "La gente de la cuenta podrá volver a entrar y sus canales vuelven a estar disponibles."
        }
        confirmLabel={account.isActive ? "Inhabilitar" : "Reactivar"}
        placeholder="Por ejemplo: falta de pago confirmada por finanzas (factura 2026-031)"
        onClose={() => setToggle(false)}
        onConfirm={async (reason) => {
          try {
            await accounts.setActive(account.id, !account.isActive, reason);
            toast.success(account.isActive ? "Cuenta inhabilitada" : "Cuenta reactivada");
            setToggle(false);
            load();
          } catch (err) {
            toast.error(apiErrorText(err, "No se pudo cambiar el estado"));
          }
        }}
      />
      {support.dialog}
    </div>
  );
}
