import { useState, type ReactNode } from "react";
import { Loader2, Mail, MessageCircle, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ConfirmModal";
import { PhoneField } from "@/components/ui/phone-field";
import { Pill, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import { api } from "@/services/api";
import { CodeInput, MethodRow, errorText, type PhoneMethodStatus, type TwoFactorStatus } from "./shared";

type Channel = "email" | "whatsapp" | "sms";

const NAMES: Record<Channel, string> = { email: "el correo", whatsapp: "WhatsApp", sms: "el SMS" };

/** Confirmación con el código enviado al agregar un respaldo. */
function ConfirmCode({ channel, sentTo, onDone, onCancel }: { channel: Channel; sentTo: string; onDone: () => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<{ changed: boolean; destination: string }>(`/auth/2fa/backup/${channel}/confirm`, { code });
      toast.success(data.changed ? `Número actualizado: los códigos llegarán a ${data.destination}` : `Activaste ${NAMES[channel]} como respaldo`);
      onDone();
    } catch (err) {
      toast.error(errorText(err, "El código no es válido"));
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ml-12 space-y-2 rounded-2xl border border-border p-4 text-sm">
      <p className="text-muted-foreground">Enviamos un código a {sentTo}. Escríbelo para confirmar.</p>
      <div className="flex flex-wrap items-center gap-2">
        <CodeInput id={`backup-${channel}`} value={code} onChange={setCode} />
        <button type="button" className={btnPrimary} disabled={busy || code.length !== 6} onClick={confirm}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar
        </button>
        <button type="button" className={btnSecondary} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

/** Respaldo con número de teléfono (WhatsApp o SMS): pedir número, enviar código, confirmar, quitar. */
function PhoneBackup({
  channel,
  icon,
  title,
  state,
  unavailableHint,
  defaultHint,
  onChanged,
  onRemove,
}: {
  channel: "whatsapp" | "sms";
  icon: ReactNode;
  title: string;
  state: PhoneMethodStatus;
  unavailableHint: string;
  defaultHint: string;
  onChanged: () => void;
  onRemove: () => void;
}) {
  const [phone, setPhone] = useState({ countryCode: "+57", phone: "" });
  const [editing, setEditing] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cancelChange = async () => {
    try {
      await api.delete(`/auth/2fa/backup/${channel}/pending`);
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "No se pudo cancelar el cambio"));
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<{ sentTo: string }>(`/auth/2fa/backup/${channel}`, { phone: `${phone.countryCode}${phone.phone}` });
      setSentTo(data.sentTo);
      setEditing(false);
    } catch (err) {
      toast.error(errorText(err, "No se pudo enviar el código"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <MethodRow
      icon={icon}
      title={title}
      badge={state.enabled ? <Pill tone="success">Activo</Pill> : !state.available ? <Pill>No disponible</Pill> : undefined}
      hint={!state.available ? unavailableHint : state.enabled ? `Enviamos el código a ${state.phone}.` : defaultHint}
      actions={
        !state.available ? undefined : state.enabled ? (
          !editing && !sentTo ? (
            <>
              <button type="button" className={btnSecondary} onClick={() => setEditing(true)}>Cambiar número</button>
              <button type="button" className={btnSecondary} onClick={onRemove}>Quitar</button>
            </>
          ) : undefined
        ) : !editing && !sentTo ? (
          <button type="button" className={btnSecondary} onClick={() => setEditing(true)}>Activar</button>
        ) : undefined
      }
    >
      {state.enabled && state.pendingPhone && !sentTo && !editing && (
        <div className="ml-12 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          Cambio a {state.pendingPhone} sin confirmar. Mientras tanto los códigos siguen llegando a {state.phone}.
          <button type="button" className="font-semibold underline" onClick={cancelChange}>Cancelar cambio</button>
          <button type="button" className="font-semibold underline" onClick={() => setEditing(true)}>Volver a intentar</button>
        </div>
      )}
      {editing && state.enabled && (
        <p className="ml-12 text-xs text-muted-foreground">El número actual ({state.phone}) seguirá funcionando hasta que confirmes el nuevo.</p>
      )}
      {editing && (
        <div className="ml-12 flex flex-wrap items-center gap-2">
          <div className="w-64">
            <PhoneField id={`${channel}-phone`} countryCode={phone.countryCode} phone={phone.phone} onChange={setPhone} required />
          </div>
          <button type="button" className={btnPrimary} disabled={busy || !phone.countryCode || phone.phone.length < 6} onClick={start}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Enviar código
          </button>
          <button type="button" className={btnSecondary} onClick={() => setEditing(false)}>Cancelar</button>
        </div>
      )}
      {sentTo && (
        <ConfirmCode
          channel={channel}
          sentTo={sentTo}
          onCancel={() => {
            setSentTo(null);
            onChanged();
          }}
          onDone={() => {
            setSentTo(null);
            onChanged();
          }}
        />
      )}
    </MethodRow>
  );
}

/** Correo, WhatsApp y SMS: solo de respaldo, se agregan con la verificación ya activa. */
export function BackupMethods({ status, onChanged }: { status: TwoFactorStatus; onChanged: () => void }) {
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState(false);
  const [removing, setRemoving] = useState<Channel | null>(null);

  const startEmail = async () => {
    setBusyEmail(true);
    try {
      const { data } = await api.post<{ sentTo: string }>("/auth/2fa/backup/email", {});
      setEmailSentTo(data.sentTo);
    } catch (err) {
      toast.error(errorText(err, "No se pudo enviar el código"));
    } finally {
      setBusyEmail(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    try {
      await api.delete(`/auth/2fa/backup/${removing}`);
      toast.success("Respaldo quitado");
      setRemoving(null);
      onChanged();
    } catch (err) {
      toast.error(errorText(err, "No se pudo quitar"));
    }
  };

  return (
    <div className="divide-y divide-border">
      <MethodRow
        icon={<Mail className="h-4 w-4" />}
        title="Código por correo"
        badge={status.email.enabled ? <Pill tone="success">Activo</Pill> : undefined}
        hint={`Te enviamos un código a ${status.email.address}. Menos seguro: quien entre a tu correo podría usarlo.`}
        actions={
          status.email.enabled ? (
            <button type="button" className={btnSecondary} onClick={() => setRemoving("email")}>Quitar</button>
          ) : !emailSentTo ? (
            <button type="button" className={btnSecondary} disabled={busyEmail} onClick={startEmail}>
              {busyEmail && <Loader2 className="h-4 w-4 animate-spin" />} Activar
            </button>
          ) : undefined
        }
      >
        {emailSentTo && (
          <ConfirmCode
            channel="email"
            sentTo={emailSentTo}
            onCancel={() => setEmailSentTo(null)}
            onDone={() => {
              setEmailSentTo(null);
              onChanged();
            }}
          />
        )}
      </MethodRow>

      <PhoneBackup
        channel="whatsapp"
        icon={<MessageCircle className="h-4 w-4" />}
        title="Código por WhatsApp"
        state={status.whatsapp}
        unavailableHint="La plataforma aún no tiene configurado su número de WhatsApp para enviar códigos."
        defaultHint="Te enviamos un código a tu WhatsApp."
        onChanged={onChanged}
        onRemove={() => setRemoving("whatsapp")}
      />

      <PhoneBackup
        channel="sms"
        icon={<MessageSquareText className="h-4 w-4" />}
        title="Código por SMS"
        state={status.sms}
        unavailableHint="El envío de SMS (Labsmobile) no está configurado en la plataforma."
        defaultHint="Te enviamos un código por mensaje de texto. El menos seguro: es vulnerable al duplicado de la SIM."
        onChanged={onChanged}
        onRemove={() => setRemoving("sms")}
      />

      <ConfirmModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title={`Quitar ${removing ? NAMES[removing] : ""} como respaldo`}
        description="Ya no podrás recibir códigos por este medio. Tus métodos principales siguen funcionando."
        confirmLabel="Quitar"
        variant="warning"
      />
    </div>
  );
}
