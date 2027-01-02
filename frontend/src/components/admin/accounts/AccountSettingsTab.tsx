import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { AlertTriangle, Loader2, Power, Settings, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { ImageCropper } from "@/components/ImageCropper";
import { ReasonDialog } from "@/components/admin/users/ReasonDialog";
import { NumberField } from "@/components/ui/number-field";
import { FieldLabel, SectionCard, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { accounts, fileUrl, type AccountOverview } from "@/services/accounts";
import { apiErrorText } from "@/services/people";
import { cn } from "@/lib/utils";
import { SwitchRow } from "./SwitchRow";

/** Datos de la cuenta y zona de peligro (inhabilitar, eliminar). Solo para quien administra cuentas. */
export function AccountSettingsTab({ account, onChanged, onToggleActive }: { account: AccountOverview; onChanged: () => void; onToggleActive: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState(account.name);
  const [maxAgents, setMaxAgents] = useState<number | null>(account.maxAgents);
  const [isDev, setIsDev] = useState(account.isDev);
  const [saving, setSaving] = useState(false);
  const [cropper, setCropper] = useState<{ src: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dangerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setName(account.name);
    setMaxAgents(account.maxAgents);
    setIsDev(account.isDev);
  }, [account.name, account.maxAgents, account.isDev]);

  // Desde el menú del listado («Eliminar…») se llega con #eliminar.
  useEffect(() => {
    if (window.location.hash === "#eliminar") dangerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const belowSeats = maxAgents !== null && maxAgents < account.seatsUsed;
  const dirty = name.trim() !== account.name || maxAgents !== account.maxAgents || isDev !== account.isDev;
  const valid = name.trim().length >= 2 && maxAgents !== null && maxAgents >= 1 && !belowSeats;

  const save = async () => {
    setSaving(true);
    try {
      const body: { name?: string; maxAgents?: number; isDev?: boolean } = {};
      if (name.trim() !== account.name) body.name = name.trim();
      if (maxAgents !== account.maxAgents && maxAgents !== null) body.maxAgents = maxAgents;
      if (isDev !== account.isDev) body.isDev = isDev;
      await accounts.update(account.id, body);
      toast.success("Cambios guardados");
      onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudieron guardar los cambios"));
    } finally {
      setSaving(false);
    }
  };

  const uploadIcon = async (file: File) => {
    setCropper(null);
    setUploading(true);
    try {
      await accounts.uploadIcon(account.id, file);
      toast.success("Icono actualizado");
      onChanged();
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudo subir el icono"));
    } finally {
      setUploading(false);
    }
  };

  const icon = fileUrl(account.iconPath);

  return (
    <div className="max-w-3xl space-y-5">
      <SectionCard title="Datos de la cuenta" icon={Settings}>
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-50 text-xl font-bold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100">
              {icon ? <img src={icon} alt="" className="h-full w-full object-cover" /> : account.name.charAt(0).toUpperCase()}
            </span>
            <label className={cn(btnSecondary, "cursor-pointer", uploading && "pointer-events-none opacity-50")}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Cambiar icono
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setCropper({ src: URL.createObjectURL(f), name: f.name });
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel>Nombre</FieldLabel>
              <input className={inputBase} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Dirección</FieldLabel>
              <input className={cn(inputBase, "cursor-not-allowed bg-muted/50 text-muted-foreground")} value={`/${account.slug}`} readOnly aria-readonly />
              <p className="mt-1 text-xs text-muted-foreground">No se cambia desde el panel: rompería enlaces, el plugin de WordPress y las integraciones.</p>
            </div>
            <div>
              <FieldLabel>Cupo de usuarios</FieldLabel>
              <NumberField aria-label="Cupo de usuarios" className={cn(inputBase, belowSeats && "border-red-400")} decimals={0} min={1} max={1000} value={maxAgents} onChange={setMaxAgents} />
              <p className={cn("mt-1 text-xs", belowSeats ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
                {belowSeats ? `Tiene ${account.seatsUsed} usuarios: el cupo no puede ser menor.` : `Hoy usa ${account.seatsUsed}. Un plan pagado lo ajusta al contratar.`}
              </p>
            </div>
            <div className="sm:pt-6">
              <SwitchRow label="Cuenta de desarrollo" hint="Envía los webhooks al entorno de desarrollo" checked={isDev} onChange={setIsDev} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {dirty && (
              <button
                type="button"
                className={btnSecondary}
                disabled={saving}
                onClick={() => {
                  setName(account.name);
                  setMaxAgents(account.maxAgents);
                  setIsDev(account.isDev);
                }}
              >
                Descartar
              </button>
            )}
            <button type="button" className={btnPrimary} disabled={!dirty || !valid || saving} onClick={save}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cambios
            </button>
          </div>
        </div>
      </SectionCard>

      <div ref={dangerRef} id="eliminar" className="rounded-3xl border border-red-200 bg-card p-6 shadow-sm dark:border-red-500/30">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-base font-extrabold tracking-tight text-foreground">Zona de peligro</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">Cada acción pide un motivo y queda en la auditoría.</p>
          </div>
        </div>
        <div className="divide-y divide-border">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <div className="min-w-0 max-w-lg">
              <p className="text-sm font-semibold text-foreground">{account.isActive ? "Inhabilitar la cuenta" : "Reactivar la cuenta"}</p>
              <p className="text-xs text-muted-foreground">
                {account.isActive
                  ? "Nadie podrá entrar (ni su gente ni soporte). No se borra nada y se puede reactivar."
                  : "La cuenta está inhabilitada. Al reactivarla, su gente vuelve a entrar."}
              </p>
            </div>
            <button type="button" onClick={onToggleActive} className={cn(btnSecondary, account.isActive && "text-red-600 hover:text-red-700 dark:text-red-400")}>
              <Power className="h-4 w-4" /> {account.isActive ? "Inhabilitar" : "Reactivar"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div className="min-w-0 max-w-lg">
              <p className="text-sm font-semibold text-foreground">Eliminar la cuenta</p>
              <p className="text-xs text-muted-foreground">
                {account.isActive
                  ? "Primero inhabilítala. Así nadie pierde el acceso por accidente."
                  : "Desaparece del panel y nadie puede entrar. Los datos se conservan en la base por si hay que recuperarla."}
              </p>
            </div>
            <button
              type="button"
              disabled={account.isActive}
              onClick={() => setDeleting(true)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /> Eliminar
            </button>
          </div>
        </div>
      </div>

      <ReasonDialog
        open={deleting}
        danger
        title={`Eliminar ${account.name}`}
        description="La cuenta desaparece del panel y nadie podrá entrar. Sus datos se conservan en la base de datos y solo se pueden recuperar con ayuda técnica."
        confirmLabel="Eliminar cuenta"
        verificationText={account.name}
        placeholder="Por ejemplo: el cliente canceló el servicio y pidió cerrar la cuenta (correo del 12/03)"
        onClose={() => setDeleting(false)}
        onConfirm={async (reason) => {
          try {
            await accounts.remove(account.id, account.name, reason);
            toast.success(`Cuenta «${account.name}» eliminada`);
            setDeleting(false);
            navigate("/admin/accounts", { replace: true });
          } catch (err) {
            toast.error(apiErrorText(err, "No se pudo eliminar la cuenta"));
          }
        }}
      />

      <AnimatePresence>
        {cropper && <ImageCropper imageSrc={cropper.src} fileName={cropper.name} aspect={1} title="Recortar icono" onCropComplete={uploadIcon} onCancel={() => setCropper(null)} />}
      </AnimatePresence>
    </div>
  );
}
