import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Ban, Check, CheckCircle2, Clock, Loader2, Mail, MoreHorizontal, Pencil, Plus, ShieldCheck, ShieldOff, UserCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { ConfirmModal } from "@/components/ConfirmModal";
import { ModalShell } from "@/components/form-ui";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { Pill, StatTile, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { PLATFORM_ROLE_DESCRIPTIONS, PLATFORM_ROLE_LABELS, type PlatformRole } from "@/lib/platform";
import { apiErrorText, relative, team, type TeamMember } from "@/services/people";
import { cn } from "@/lib/utils";

const ROLE_OPTIONS = (Object.keys(PLATFORM_ROLE_LABELS) as PlatformRole[]).map((r) => ({ value: r, label: PLATFORM_ROLE_LABELS[r] }));

/**
 * Equipo de la plataforma: pocas personas con mucho alcance. Se invitan por correo (definen su
 * propia contraseña), no pertenecen a cuentas y deben usar la verificación en dos pasos.
 */
export function PlatformTeam() {
  const { user: me } = useAuth();
  const [members, setMembers] = useState<TeamMember[] | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; m: TeamMember } | null>(null);
  const [form, setForm] = useState<TeamMember | "new" | null>(null);
  const [toggle, setToggle] = useState<TeamMember | null>(null);
  const [reset2fa, setReset2fa] = useState<TeamMember | null>(null);

  const load = () => team.list().then(setMembers).catch(() => setMembers([]));
  useEffect(() => {
    load();
    const close = () => setMenu(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  const list = members ?? [];
  const no2fa = list.filter((m) => !m.twoFactorEnabled && m.isActive).length;
  const pending = list.filter((m) => m.needsPasswordSetup).length;

  const openMenu = (e: React.MouseEvent, m: TeamMember) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 270), y: Math.min(e.clientY, window.innerHeight - 240), m });
  };

  const resendSetup = async (m: TeamMember) => {
    try {
      const r = await team.resendSetup(m.id);
      if (r.emailSent) toast.success(`Enviamos de nuevo el correo a ${m.email}`);
      else toast.error("No se pudo enviar el correo. Revisa la configuración de correo del servidor.");
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudo reenviar el acceso"));
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatTile icon={Users} label="Personas en el equipo" value={list.length} />
        <StatTile icon={ShieldCheck} label="Sin verificación en dos pasos" value={no2fa} tone={no2fa ? "warning" : "success"} hint={no2fa ? "No tienen las acciones críticas" : "Todo el equipo protegido"} />
        <StatTile icon={Mail} label="Invitaciones sin aceptar" value={pending} tone={pending ? "warning" : "neutral"} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          El equipo opera el panel y entra a las cuentas de clientes como soporte, sin pertenecer a ellas. Cada persona define su contraseña desde el correo de invitación.
        </p>
        <button type="button" className={btnPrimary} onClick={() => setForm("new")}>
          <Plus className="h-4 w-4" /> Invitar al equipo
        </button>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        {members === null ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3">Persona</th>
                  <th className="px-5 py-3">Rol</th>
                  <th className="px-5 py-3">Verificación</th>
                  <th className="px-5 py-3">Último ingreso</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="w-12 px-3 py-3" />
                </tr>
              </thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.id} onContextMenu={(e) => openMenu(e, m)} className={cn("border-b border-border transition-colors last:border-0", menu?.m.id === m.id ? "bg-brand-50/60 dark:bg-brand-700/20" : "hover:bg-muted/40")}>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white", !m.isActive && "opacity-50")}>
                          {m.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-semibold text-foreground">
                            {m.name} {m.id === me?.id && <Pill tone="brand">Tú</Pill>}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Pill tone="brand" icon={ShieldCheck}>{PLATFORM_ROLE_LABELS[m.platformRole]}</Pill>
                    </td>
                    <td className="px-5 py-3.5">
                      {m.twoFactorEnabled ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 dark:text-green-400"><CheckCircle2 className="h-3.5 w-3.5" /> Activa</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" /> Pendiente</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5" /> {m.needsPasswordSetup ? "Aún no entra" : relative(m.lastLoginAt)}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <Pill tone={m.isActive ? "success" : "danger"}>{m.isActive ? "Activo" : "Inhabilitado"}</Pill>
                        {m.needsPasswordSetup && <Pill tone="warning">Invitación sin aceptar</Pill>}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <button type="button" aria-label={`Acciones de ${m.name}`} onClick={(e) => openMenu(e, m)} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {menu && (
        <div className="fixed z-[100] w-64 rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl" style={{ top: menu.y, left: menu.x }} onClick={(e) => e.stopPropagation()}>
          <div className="mb-1 border-b border-border px-3 pb-2 pt-1">
            <p className="truncate text-sm font-semibold text-foreground">{menu.m.name}</p>
            <p className="truncate text-xs text-muted-foreground">{menu.m.email}</p>
          </div>
          <MenuItem icon={Pencil} onClick={() => { setForm(menu.m); setMenu(null); }}>
            {menu.m.id === me?.id ? "Editar mis datos" : "Editar datos y rol"}
          </MenuItem>
          {menu.m.needsPasswordSetup && (
            <MenuItem icon={Mail} onClick={() => { resendSetup(menu.m); setMenu(null); }}>Reenviar invitación</MenuItem>
          )}
          {menu.m.twoFactorEnabled && menu.m.id !== me?.id && (
            <MenuItem icon={ShieldOff} onClick={() => { setReset2fa(menu.m); setMenu(null); }}>Reiniciar verificación en dos pasos</MenuItem>
          )}
          {menu.m.id !== me?.id && (
            <>
              <div className="my-1.5 border-t border-border" />
              <MenuItem icon={menu.m.isActive ? Ban : UserCheck} danger={menu.m.isActive} onClick={() => { setToggle(menu.m); setMenu(null); }}>
                {menu.m.isActive ? "Inhabilitar acceso" : "Habilitar acceso"}
              </MenuItem>
            </>
          )}
        </div>
      )}

      {form && <TeamForm member={form === "new" ? null : form} isMe={form !== "new" && form.id === me?.id} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}

      <ConfirmModal
        open={!!toggle}
        onClose={() => setToggle(null)}
        onConfirm={async () => {
          if (!toggle) return;
          try {
            await team.setActive(toggle.id, !toggle.isActive);
            toast.success(toggle.isActive ? "Acceso inhabilitado" : "Acceso habilitado");
            setToggle(null);
            load();
          } catch (err) {
            toast.error(apiErrorText(err, "No se pudo cambiar el acceso"));
          }
        }}
        title={toggle?.isActive ? "Inhabilitar acceso" : "Habilitar acceso"}
        description={toggle?.isActive ? `${toggle?.name} no podrá entrar al panel ni a las cuentas de clientes hasta que lo vuelvas a habilitar.` : `${toggle?.name} podrá volver a entrar.`}
        confirmLabel={toggle?.isActive ? "Inhabilitar" : "Habilitar"}
        variant={toggle?.isActive ? "warning" : "default"}
      />
      <ConfirmModal
        open={!!reset2fa}
        onClose={() => setReset2fa(null)}
        onConfirm={async () => {
          if (!reset2fa) return;
          try {
            await team.resetTwoFactor(reset2fa.id);
            toast.success("Verificación reiniciada. Deberá configurarla al volver a entrar.");
            setReset2fa(null);
            load();
          } catch (err) {
            toast.error(apiErrorText(err, "No se pudo reiniciar la verificación"));
          }
        }}
        title="Reiniciar verificación en dos pasos"
        description={`${reset2fa?.name ?? ""} perderá sus métodos y códigos de recuperación y tendrá que configurarla de nuevo. Hazlo solo si confirmaste su identidad por otro medio. Se le enviará un aviso por correo.`}
        confirmLabel="Reiniciar"
        variant="warning"
        verificationText="REINICIAR"
        verificationPlaceholder="Escribe REINICIAR"
      />
    </div>
  );
}

function MenuItem({ icon: Icon, children, onClick, danger }: { icon: typeof Pencil; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors", danger ? "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10" : "text-foreground hover:bg-muted")}>
      <Icon className="h-4 w-4 shrink-0" /> {children}
    </button>
  );
}

/** Invitar a alguien al equipo o editar sus datos y su rol. */
function TeamForm({ member, isMe, onClose, onSaved }: { member: TeamMember | null; isMe: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(member?.name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [role, setRole] = useState<PlatformRole>(member?.platformRole ?? "platform_support");
  const [saving, setSaving] = useState(false);
  const valid = name.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  const save = async () => {
    setSaving(true);
    try {
      if (!member) {
        const r = await team.invite({ name: name.trim(), email: email.trim(), platformRole: role });
        if (r.emailSent) toast.success(`Invitación enviada a ${email.trim()}`);
        else toast.warning("Se creó el usuario, pero no se pudo enviar el correo. Reenvíalo desde el menú cuando el correo funcione.");
      } else {
        await team.update(member.id, { name: name.trim(), email: email.trim() });
        if (!isMe && role !== member.platformRole) await team.setRole(member.id, role);
        toast.success("Cambios guardados");
      }
      onSaved();
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudo guardar"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={member ? `Editar ${member.name}` : "Invitar al equipo de la plataforma"} onClose={onClose} busy={saving} wide>
      <div className="space-y-5 px-6 py-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Nombre completo</span>
            <input className={inputBase} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Juan Pérez" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Correo</span>
            <input className={inputBase} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="juan@metri.chat" />
            {!member && <span className="mt-1 block text-[11px] text-muted-foreground">Usa el correo de la empresa. Debe ser distinto al de cualquier usuario de cuentas.</span>}
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-foreground">Rol en la plataforma</span>
          {isMe ? (
            <p className="text-sm text-foreground">{PLATFORM_ROLE_LABELS[role]} <span className="text-xs text-muted-foreground">· no puedes cambiar tu propio rol</span></p>
          ) : (
            <DropdownSelect tall className="sm:max-w-sm" value={role} onChange={(v) => setRole(v as PlatformRole)} options={ROLE_OPTIONS} />
          )}
          <span className="mt-1 block text-xs text-muted-foreground">{PLATFORM_ROLE_DESCRIPTIONS[role]}.</span>
        </label>
        {!member && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200">
            <Mail className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Le enviaremos un correo para que defina su contraseña (el enlace vence en 48 horas). Al entrar deberá configurar la verificación en dos pasos; hasta entonces no tendrá las acciones críticas.</span>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
        <button type="button" className={btnSecondary} onClick={onClose} disabled={saving}>Cancelar</button>
        <button type="button" className={btnPrimary} onClick={save} disabled={!valid || saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : member ? <Check className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
          {member ? "Guardar cambios" : "Enviar invitación"}
        </button>
      </div>
    </ModalShell>
  );
}
