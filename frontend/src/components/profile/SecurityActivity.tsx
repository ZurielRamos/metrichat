import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { api } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { SectionCard } from "@/components/ui/module-ui";
import { PLATFORM_ROLE_LABELS, type PlatformRole } from "@/lib/platform";

interface SecurityEvent {
  id: string;
  action: string;
  adminEmail: string;
  adminUserId: string;
  metadata: Record<string, any> | null;
  createdAt: string;
}

const channelLabel = (c?: string) => (c === "whatsapp" ? "WhatsApp" : c === "sms" ? "SMS" : c === "email" ? "el correo" : "un respaldo");

/** Frase en español para cada evento de seguridad. */
function describe(e: SecurityEvent): string {
  const m = e.metadata ?? {};
  switch (e.action) {
    case "auth.password_changed":
      return "Cambiaste tu contraseña";
    case "auth.2fa.totp_added":
      return "Activaste la app autenticadora";
    case "auth.2fa.totp_removed":
      return "Quitaste la app autenticadora";
    case "auth.2fa.passkey_added":
      return m.label ? `Registraste la llave de acceso «${m.label}»` : "Registraste una llave de acceso";
    case "auth.2fa.passkey_removed":
      return m.label ? `Quitaste la llave de acceso «${m.label}»` : "Quitaste una llave de acceso";
    case "auth.2fa.backup_added":
      return `Agregaste ${channelLabel(m.channel)} como respaldo`;
    case "auth.2fa.backup_changed":
      return `Cambiaste el número de ${channelLabel(m.channel)} de respaldo`;
    case "auth.2fa.backup_removed":
      return `Quitaste ${channelLabel(m.channel)} como respaldo`;
    case "auth.2fa.recovery_regenerated":
      return "Generaste nuevos códigos de recuperación";
    case "auth.2fa.preferred_changed":
      return "Cambiaste tu método principal";
    case "auth.2fa.reset":
      return "Se restableció tu verificación en dos pasos";
    case "platform.role.set": {
      const to = m.to as PlatformRole | null;
      return to ? `Tu rol de plataforma pasó a «${PLATFORM_ROLE_LABELS[to] ?? to}»` : "Se quitó tu rol de plataforma";
    }
    default:
      return e.action.startsWith("auth.2fa.") ? "Cambio en tu verificación en dos pasos" : "Cambio de seguridad";
  }
}

/** Últimos cambios de seguridad sobre la propia cuenta: quién, qué y cuándo. */
export function SecurityActivity() {
  const { user } = useAuth();
  const [events, setEvents] = useState<SecurityEvent[] | null>(null);

  useEffect(() => {
    api
      .get<SecurityEvent[]>("/auth/security-activity")
      .then(({ data }) => setEvents(data))
      .catch(() => setEvents([]));
  }, []);

  return (
    <SectionCard icon={History} title="Actividad de seguridad" description="Los últimos cambios en tu acceso. Si no reconoces alguno, cambia tu contraseña.">
      {events === null ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : events.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">Aún no hay cambios de seguridad registrados.</p>
      ) : (
        <ol className="space-y-0">
          {events.map((e, i) => {
            // Cambios hechos por el equipo técnico (scripts) o por otra persona, p. ej. un owner.
            const byScript = !!e.adminEmail?.startsWith("script:");
            const byOther = byScript || e.adminUserId !== user?.id;
            const actor = byScript ? "el equipo técnico" : e.adminEmail;
            return (
              <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
                {i < events.length - 1 && <span className="absolute left-[7px] top-4 h-full w-px bg-border" aria-hidden />}
                <span className={`relative mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${byOther ? "border-amber-500 bg-amber-100 dark:bg-amber-500/20" : "border-brand-500 bg-brand-100 dark:bg-brand-500/20"}`} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{describe(e)}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(e.createdAt).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    {byOther && ` · por ${actor}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </SectionCard>
  );
}
