import { Link } from "react-router-dom";
import { Bot, Coins, Copy, Info, Megaphone, MessagesSquare, Radio, UserRound, Users, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { KeyValueList, Pill, SectionCard, StatTile } from "@/components/ui/module-ui";
import { commercialStatus, fmtCredits, type AccountOverview } from "@/services/accounts";
import { fmtDate, relative } from "@/services/people";

const CHANNEL_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  instagram: "Instagram",
  sms: "SMS",
  llamada: "Llamada",
  call: "Llamada",
  email_transaccional: "Email",
  email: "Email",
  form: "Formulario",
  chat: "Chat web",
  evolution: "Chat genérico",
};

const n = (v: number) => v.toLocaleString("es-CO");

export function AccountSummaryTab({ account }: { account: AccountOverview }) {
  const u = account.usage;
  const cs = commercialStatus(account);
  const copyId = () => navigator.clipboard?.writeText(account.id).then(() => toast.success("ID copiado"), () => {});

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile icon={Coins} label="Créditos disponibles" value={fmtCredits(account.credits)} tone={account.credits <= 0 ? "warning" : "neutral"} hint={account.credits <= 0 ? "Sin saldo: los envíos se detienen" : undefined} />
        <StatTile
          icon={Users}
          label="Usuarios"
          value={`${account.seatsUsed} de ${account.maxAgents}`}
          tone={account.seatsUsed >= account.maxAgents ? "warning" : "neutral"}
          hint={account.seatsUsed >= account.maxAgents ? "Cupo lleno: no puede invitar a más" : `${account.maxAgents - account.seatsUsed} cupos libres`}
        />
        <StatTile icon={UserRound} label="Contactos" value={n(u.contacts)} hint={`${n(u.contactsLast30d)} nuevos en 30 días`} />
        <StatTile icon={MessagesSquare} label="Mensajes en 30 días" value={n(u.messagesLast30d)} hint={`${n(u.outboundLast30d)} enviados · ${n(u.openConversations)} conversaciones abiertas`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <SectionCard title="Uso de la cuenta" icon={Radio}>
            <div className="grid gap-3 sm:grid-cols-3">
              <UsageItem icon={Megaphone} label="Campañas" value={n(u.campaigns)} hint={`${n(u.activeCampaigns)} activas`} />
              <UsageItem icon={Bot} label="Automatizaciones" value={n(u.automations)} hint={`${n(u.activeAutomations)} activas`} />
              <UsageItem icon={UsersRound} label="Equipos" value={n(u.teams)} />
            </div>
            <div className="mt-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Canales</p>
              {account.channels.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aún no ha conectado canales.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {account.channels.map((c) => (
                    <Pill key={c.channel} tone={c.connected === c.total ? "success" : c.connected === 0 ? "danger" : "warning"}>
                      {CHANNEL_LABELS[c.channel] ?? c.channel} · {c.connected} de {c.total} conectados
                    </Pill>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>
        </div>

        <div className="space-y-5">
          <SectionCard title="Propietario" icon={UserRound}>
            {account.owner ? (
              <Link to={`/admin/users/${account.owner.id}`} className="flex items-center gap-3 rounded-2xl p-2 -m-2 transition-colors hover:bg-muted/60">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100">
                  {account.owner.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{account.owner.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{account.owner.email}</p>
                </div>
              </Link>
            ) : (
              <p className="text-sm text-amber-700 dark:text-amber-300">
                La cuenta no tiene un propietario activo. Entra a la cuenta como soporte para invitar a uno o pedir que acepten la invitación pendiente.
              </p>
            )}
          </SectionCard>
          <SectionCard title="Información" icon={Info}>
            <KeyValueList
              items={[
                {
                  label: "ID",
                  mono: true,
                  value: (
                    <button type="button" onClick={copyId} className="inline-flex items-center gap-1.5 hover:text-brand-700 dark:hover:text-brand-200" title="Copiar">
                      {account.id.slice(0, 8)}… <Copy className="h-3 w-3" />
                    </button>
                  ),
                },
                { label: "Dirección", value: `/${account.slug}` },
                { label: "Plan", value: cs.hint ? `${cs.label} · ${cs.hint}` : cs.label },
                { label: "Última actividad", value: relative(account.lastActivityAt) },
                { label: "Creada", value: fmtDate(account.createdAt) },
                { label: "Última modificación", value: fmtDate(account.updatedAt) },
              ]}
            />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

function UsageItem({ icon: Icon, label, value, hint }: { icon: React.ElementType; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/30 p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5 text-accent-600 dark:text-accent-400" /> {label}
      </p>
      <p className="mt-1 text-xl font-extrabold tracking-tight text-foreground">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
