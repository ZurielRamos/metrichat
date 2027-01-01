import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Fingerprint, KeyRound, Loader2, Lock, LogOut, Mail, MessageSquare, ShieldAlert, ShieldCheck, Smartphone } from "lucide-react";
import { api } from "@/services/api";
import { TWO_FACTOR_SETUP_PATH, useAuth } from "@/context/AuthContext";
import { Pill, SectionCard, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import type { TwoFactorStatus } from "@/components/security/shared";

const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }) : "";

const METHOD_LABELS: Record<string, string> = {
  passkey: "Llave de acceso",
  totp: "App autenticadora",
  email: "Correo",
  whatsapp: "WhatsApp",
  sms: "SMS",
};

/** Fila de un método o dato de seguridad. */
function Row({ icon: Icon, title, detail, right }: { icon: typeof Lock; title: string; detail?: string; right?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
      </div>
      {right}
    </li>
  );
}

/**
 * Seguridad de la persona: contraseña, verificación en dos pasos (solo para el equipo de la
 * plataforma, que la tiene obligatoria) y la sesión actual.
 */
export function SecurityCard({ onChangePassword }: { onChangePassword: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const tf = user?.twoFactor;
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [loading, setLoading] = useState(!!tf?.required);

  useEffect(() => {
    if (!tf?.required) return;
    api
      .get<TwoFactorStatus>("/auth/2fa")
      .then(({ data }) => setStatus(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [tf?.required]);

  const signOut = () => {
    logout();
    navigate("/login", { replace: true });
  };

  // Estado de la verificación en dos pasos.
  let state: { tone: "success" | "warning" | "danger"; label: string; text: string; action: React.ReactNode } | null = null;
  if (tf?.required) {
    if (!tf.enabled) {
      state = {
        tone: tf.graceUntil ? "warning" : "danger",
        label: tf.graceUntil ? "Pendiente" : "Obligatoria",
        text: tf.graceUntil
          ? `Tienes hasta el ${fmtDate(tf.graceUntil)} para activarla. Mientras tanto no puedes gestionar el equipo, cerrar períodos ni entrar a las cuentas de clientes.`
          : "Tu rol la exige: actívala para usar el panel.",
        action: (
          <button type="button" className={btnPrimary} onClick={() => navigate(TWO_FACTOR_SETUP_PATH)}>
            <ShieldCheck className="h-4 w-4" /> Configurar ahora
          </button>
        ),
      };
    } else if (!tf.verified) {
      state = {
        tone: "warning",
        label: "Sesión sin verificar",
        text: "La tienes activa, pero esta sesión no pasó el segundo paso. Vuelve a iniciar sesión con tu código para usar las acciones críticas.",
        action: (
          <button type="button" className={btnPrimary} onClick={signOut}>
            <LogOut className="h-4 w-4" /> Volver a iniciar sesión
          </button>
        ),
      };
    } else {
      state = {
        tone: "success",
        label: "Activa",
        text: status?.enabledAt ? `Protege tu cuenta desde el ${fmtDate(status.enabledAt)}.` : "Protege tu acceso a la plataforma.",
        action: (
          <button type="button" className={btnSecondary} onClick={() => navigate(TWO_FACTOR_SETUP_PATH)}>
            <ShieldCheck className="h-4 w-4" /> Administrar métodos
          </button>
        ),
      };
    }
  }

  const methods: { icon: typeof Lock; title: string; detail?: string; preferred?: boolean }[] = [];
  if (status?.enabled) {
    for (const p of status.passkeys) {
      methods.push({ icon: Fingerprint, title: p.label || "Llave de acceso", detail: p.lastUsedAt ? `Usada por última vez el ${fmtDate(p.lastUsedAt)}` : `Registrada el ${fmtDate(p.createdAt)}`, preferred: status.preferred === "passkey" });
    }
    if (status.totp.enabled) methods.push({ icon: Smartphone, title: "App autenticadora", detail: "Código de 6 dígitos", preferred: status.preferred === "totp" });
    if (status.email.enabled) methods.push({ icon: Mail, title: "Correo (respaldo)", detail: status.email.address, preferred: status.preferred === "email" });
    if (status.whatsapp.enabled) methods.push({ icon: MessageSquare, title: "WhatsApp (respaldo)", detail: status.whatsapp.phone ?? undefined, preferred: status.preferred === "whatsapp" });
    if (status.sms.enabled) methods.push({ icon: MessageSquare, title: "SMS (respaldo)", detail: status.sms.phone ?? undefined, preferred: status.preferred === "sms" });
  }

  return (
    <SectionCard icon={ShieldCheck} title="Seguridad" description="Cómo proteges el acceso a tu cuenta.">
      <ul className="divide-y divide-border rounded-2xl border border-border">
        <Row
          icon={Lock}
          title="Contraseña"
          detail="Usa una que no uses en otros sitios."
          right={
            <button type="button" className={btnSecondary} onClick={onChangePassword}>
              Cambiar
            </button>
          }
        />
        <Row
          icon={LogOut}
          title="Sesión actual"
          detail={user?.email}
          right={
            <button type="button" className={btnSecondary} onClick={signOut}>
              Cerrar sesión
            </button>
          }
        />
      </ul>

      {state && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-bold text-foreground">
              {state.tone === "success" ? <ShieldCheck className="h-4 w-4 text-green-600" /> : <ShieldAlert className="h-4 w-4 text-amber-600" />}
              Verificación en dos pasos
              <Pill tone={state.tone}>{state.label}</Pill>
            </p>
            {state.action}
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">{state.text}</p>

          {loading ? (
            <Loader2 className="mt-4 h-5 w-5 animate-spin text-muted-foreground" />
          ) : status?.enabled ? (
            <>
              <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
                {methods.map((m, i) => (
                  <Row key={i} icon={m.icon} title={m.title} detail={m.detail} right={m.preferred ? <Pill tone="brand">Principal</Pill> : undefined} />
                ))}
                <Row
                  icon={KeyRound}
                  title="Códigos de recuperación"
                  detail="Para entrar si pierdes tus dispositivos. Cada uno sirve una vez."
                  right={
                    <Pill tone={status.recoveryCodesLeft <= 3 ? "warning" : "neutral"}>
                      {status.recoveryCodesLeft} {status.recoveryCodesLeft === 1 ? "disponible" : "disponibles"}
                    </Pill>
                  }
                />
              </ul>
              {status.recoveryCodesLeft <= 3 && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Te quedan pocos códigos: genera nuevos desde «Administrar métodos».</p>
              )}
              {methods.length < 2 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Te recomendamos un segundo método ({status.totp.enabled ? METHOD_LABELS.passkey : METHOD_LABELS.totp}) por si pierdes el primero.
                </p>
              )}
            </>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}
