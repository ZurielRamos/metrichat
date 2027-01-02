import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Ban, Building2, Clock, ExternalLink, History, Info, KeyRound, Loader2, Mail, Send, UserCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { ReasonDialog } from "@/components/admin/users/ReasonDialog";
import { KeyValueList, Pill, SectionCard, btnSecondary } from "@/components/ui/module-ui";
import { canPlatform } from "@/lib/platform";
import { tenantRoleLabel } from "@/lib/tenantRoles";
import { apiErrorText, fmtDate, people, relative, type PersonDetail as Detail } from "@/services/people";
import { cn } from "@/lib/utils";

const ACTION_LABELS: Record<string, string> = {
  "people.password_reset_sent": "Se envió un enlace para restablecer la contraseña",
  "people.access_resent": "Se reenvió el acceso a una cuenta",
  "people.disabled": "Se inhabilitó el acceso",
  "people.enabled": "Se habilitó el acceso",
  "auth.password_changed": "Cambió su contraseña",
  "auth.2fa.reset": "Se restableció la verificación en dos pasos",
  "auth.2fa.totp_added": "Activó la app de autenticación",
  "auth.2fa.totp_removed": "Quitó la app de autenticación",
  "auth.2fa.passkey_added": "Agregó una llave de acceso",
  "auth.2fa.passkey_removed": "Quitó una llave de acceso",
  "auth.2fa.backup_added": "Agregó un método de respaldo",
  "auth.2fa.backup_changed": "Cambió el método de respaldo",
  "auth.2fa.backup_removed": "Quitó el método de respaldo",
  "auth.2fa.recovery_regenerated": "Generó nuevos códigos de recuperación",
  "platform.role.set": "Cambio de rol en la plataforma",
};

const MEMBERSHIP_STATUS: Record<string, { label: string; tone: "success" | "warning" | "neutral" }> = {
  active: { label: "Activa", tone: "success" },
  pending: { label: "Invitación pendiente", tone: "warning" },
  removed: { label: "Retirada", tone: "neutral" },
};

type Pending =
  | { kind: "reset" }
  | { kind: "status"; isActive: boolean }
  | { kind: "access"; tenantId: string; tenantName: string }
  | null;

/** Ficha de una persona: sus datos, las cuentas a las que pertenece, su historial y las acciones de soporte. */
export function PersonDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const canAct = canPlatform(me, "tenants.manage");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);

  const load = useCallback(
    () =>
      people
        .detail(id)
        .then((d) => {
          setDetail(d);
          setError(null);
        })
        .catch((err) => setError(apiErrorText(err, "No se pudo cargar la persona"))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  const run = async (reason: string) => {
    if (!detail || !pending) return;
    try {
      if (pending.kind === "reset") {
        await people.sendPasswordReset(detail.id, reason);
        toast.success(`Enviamos el enlace a ${detail.email}`);
      } else if (pending.kind === "status") {
        await people.setActive(detail.id, pending.isActive, reason);
        toast.success(pending.isActive ? "Acceso habilitado" : "Acceso inhabilitado");
      } else {
        await people.resendAccess(detail.id, pending.tenantId, reason);
        toast.success(`Reenviamos el acceso a ${pending.tenantName}`);
      }
      setPending(null);
      load();
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudo completar la acción"));
    }
  };

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm font-bold text-foreground">{error}</p>
        <button type="button" className={btnSecondary} onClick={() => navigate("/admin/users")}>
          <ArrowLeft className="h-4 w-4" /> Volver a Usuarios
        </button>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  const activeMemberships = detail.memberships.filter((m) => m.status !== "removed");

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-1 pb-2 pt-4">
        <Link to="/admin/users" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Usuarios
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span
              className={cn(
                "flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xl font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100",
                !detail.isActive && "opacity-50",
              )}
            >
              {detail.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-3xl font-extrabold tracking-tight text-foreground">{detail.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">{detail.email}</span>
                <Pill tone={detail.isActive ? "success" : "danger"}>{detail.isActive ? "Activa" : "Inhabilitada"}</Pill>
                {detail.needsPasswordSetup && <Pill tone="warning">Sin contraseña</Pill>}
              </div>
            </div>
          </div>
          {canAct && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnSecondary} disabled={!detail.isActive} onClick={() => setPending({ kind: "reset" })} title={detail.isActive ? undefined : "Habilita el acceso antes de enviar el enlace"}>
                <KeyRound className="h-4 w-4" /> Enviar enlace para restablecer
              </button>
              <button
                type="button"
                className={cn(btnSecondary, detail.isActive && "text-red-600 hover:text-red-700 dark:text-red-400")}
                onClick={() => setPending({ kind: "status", isActive: !detail.isActive })}
              >
                {detail.isActive ? <Ban className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                {detail.isActive ? "Inhabilitar" : "Habilitar"}
              </button>
            </div>
          )}
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="min-h-0 flex-1 overflow-auto py-4"
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="space-y-5">
            <SectionCard title="Datos" icon={UserRound}>
              <KeyValueList
                items={[
                  { label: "Correo", value: detail.email },
                  { label: "Creada", value: fmtDate(detail.createdAt) },
                  { label: "Último ingreso", value: detail.lastLoginAt ? `${relative(detail.lastLoginAt)} · ${fmtDate(detail.lastLoginAt, true)}` : "Nunca" },
                  { label: "Contraseña", value: detail.needsPasswordSetup ? "Aún no la define" : "Definida" },
                ]}
              />
            </SectionCard>
            <div className="flex gap-3 rounded-3xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-600 dark:text-accent-400" />
              <p>
                Para agregar a esta persona a otra cuenta o cambiar su rol, hazlo desde la propia cuenta con su invitación: así se respeta el cupo de usuarios del plan y
                la cuenta decide quién entra. Aquí nadie define contraseñas: se envía un enlace para que la persona elija la suya.
              </p>
            </div>
          </div>

          <div className="space-y-5">
            <SectionCard title="Cuentas" description={`${activeMemberships.length} ${activeMemberships.length === 1 ? "cuenta" : "cuentas"} con acceso`} icon={Building2}>
              {detail.memberships.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pertenece a ninguna cuenta.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {detail.memberships.map((m) => {
                    const st = MEMBERSHIP_STATUS[m.status] ?? { label: m.status, tone: "neutral" as const };
                    return (
                      <li key={m.tenantId} className={cn("flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0", m.status === "removed" && "opacity-60")}>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{m.tenantName}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Pill tone="brand">{tenantRoleLabel(m.role)}</Pill>
                            <Pill tone={st.tone}>{st.label}</Pill>
                            {!m.tenantActive && <Pill tone="danger">Cuenta inactiva</Pill>}
                            <span className="text-xs text-muted-foreground">desde {fmtDate(m.since)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canAct && m.status !== "removed" && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted"
                              onClick={() => setPending({ kind: "access", tenantId: m.tenantId, tenantName: m.tenantName })}
                            >
                              <Send className="h-3.5 w-3.5" /> Reenviar acceso
                            </button>
                          )}
                          <Link
                            to={`/admin/accounts/${m.tenantId}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Abrir cuenta
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>

            <SectionCard title="Historial" description="Cambios de seguridad y acciones de soporte sobre esta persona" icon={History}>
              {detail.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no hay movimientos registrados.</p>
              ) : (
                <ul className="space-y-3">
                  {detail.history.map((h) => (
                    <li key={h.id} className="flex gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        {h.action.startsWith("people.") ? <Mail className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">
                          {ACTION_LABELS[h.action] ?? h.action}
                          {h.metadata?.tenantName ? ` · ${h.metadata.tenantName}` : ""}
                        </p>
                        {h.metadata?.reason && <p className="mt-0.5 text-sm text-muted-foreground">«{h.metadata.reason}»</p>}
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {fmtDate(h.createdAt, true)}
                          {h.byOther ? ` · por ${h.actorEmail}` : " · la propia persona"}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>
        </div>
      </motion.div>

      <ReasonDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        onConfirm={run}
        danger={pending?.kind === "status" && !pending.isActive}
        title={
          pending?.kind === "reset"
            ? "Enviar enlace para restablecer"
            : pending?.kind === "status"
              ? pending.isActive
                ? `Habilitar a ${detail.name}`
                : `Inhabilitar a ${detail.name}`
              : `Reenviar acceso a ${pending?.kind === "access" ? pending.tenantName : ""}`
        }
        description={
          pending?.kind === "reset"
            ? `Enviaremos a ${detail.email} un enlace para que defina una contraseña nueva. La actual sigue funcionando hasta que la cambie.`
            : pending?.kind === "status"
              ? pending.isActive
                ? "La persona podrá volver a entrar a sus cuentas."
                : "La persona no podrá entrar a ninguna cuenta hasta que la habilites. No se borra nada."
              : detail.needsPasswordSetup
                ? "Le enviaremos de nuevo la invitación para que defina su contraseña."
                : "Le enviaremos un correo con el enlace para entrar a la cuenta."
        }
        confirmLabel={pending?.kind === "reset" ? "Enviar enlace" : pending?.kind === "status" ? (pending.isActive ? "Habilitar" : "Inhabilitar") : "Reenviar"}
      />
    </div>
  );
}
