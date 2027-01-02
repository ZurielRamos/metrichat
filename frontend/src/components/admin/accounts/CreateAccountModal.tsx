import { useState } from "react";
import { AnimatePresence } from "framer-motion";
import { CheckCircle2, Loader2, Upload, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ModalShell } from "@/components/form-ui";
import { ImageCropper } from "@/components/ImageCropper";
import { NumberField } from "@/components/ui/number-field";
import { FieldLabel, btnPrimary, btnSecondary, inputBase } from "@/components/ui/module-ui";
import { api } from "@/services/api";
import { apiErrorText } from "@/services/people";
import { cn } from "@/lib/utils";
import { SwitchRow } from "./SwitchRow";

const slugOf = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const EMPTY = { name: "", ownerEmail: "", ownerName: "", maxAgents: 5 as number | null, isDev: false, monthlyCredits: 0 as number | null, rollover: false };

/** Alta de una cuenta desde el panel: nombre (y su dirección), icono, propietario, cupo y créditos mensuales. */
export function CreateAccountModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string | null) => void }) {
  const [form, setForm] = useState(EMPTY);
  const [nameStatus, setNameStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [icon, setIcon] = useState<File | null>(null);
  const [iconPreview, setIconPreview] = useState<string | null>(null);
  const [cropper, setCropper] = useState<{ src: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const slug = slugOf(form.name);

  const checkName = async () => {
    if (!slug) return setNameStatus("idle");
    setNameStatus("checking");
    try {
      const { data } = await api.get<{ available: boolean }>(`/tenants/check-slug/${slug}`);
      setNameStatus(data.available ? "available" : "taken");
    } catch {
      setNameStatus("idle");
    }
  };

  const emailOk = !form.ownerEmail.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.ownerEmail.trim());
  const canSave = !saving && form.name.trim().length >= 2 && !!slug && nameStatus !== "taken" && nameStatus !== "checking" && emailOk && (form.maxAgents ?? 0) >= 1;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("name", form.name.trim());
      fd.append("slug", slug);
      if (icon) fd.append("icon", icon);
      fd.append("maxAgents", String(form.maxAgents ?? 5));
      fd.append("isDev", String(form.isDev));
      if (form.ownerEmail.trim()) {
        fd.append("ownerEmail", form.ownerEmail.trim());
        if (form.ownerName.trim()) fd.append("ownerName", form.ownerName.trim());
      }
      fd.append("planType", "monthly");
      fd.append("monthlyCredits", String(form.monthlyCredits ?? 0));
      fd.append("rollover", String(form.rollover));
      const { data } = await api.post<{ id?: string; tenant?: { id: string } }>("/tenants", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(`Cuenta «${form.name.trim()}» creada`);
      onCreated(data?.id ?? data?.tenant?.id ?? null);
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudo crear la cuenta"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ModalShell title="Nueva cuenta" onClose={onClose} busy={saving} wide>
        <form onSubmit={submit}>
          <div className="space-y-6 px-6 py-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <div>
                <FieldLabel>Nombre de la organización</FieldLabel>
                <div className="relative">
                  <input
                    autoFocus
                    required
                    maxLength={100}
                    autoComplete="off"
                    spellCheck={false}
                    className={cn(inputBase, "pr-10", nameStatus === "taken" && "border-red-400 focus:border-red-500")}
                    value={form.name}
                    onChange={(e) => {
                      setForm({ ...form, name: e.target.value });
                      setNameStatus("idle");
                    }}
                    onBlur={checkName}
                    placeholder="Por ejemplo: Clínica Dental Sonrisas"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2">
                    {nameStatus === "checking" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                    {nameStatus === "available" && <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />}
                    {nameStatus === "taken" && <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />}
                  </span>
                </div>
                <p className={cn("mt-1 text-xs", nameStatus === "taken" ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
                  {nameStatus === "taken" ? "Ya hay una cuenta con esa dirección. Cambia el nombre." : slug ? <>Dirección: <span className="font-mono">/{slug}</span> (no se podrá cambiar desde el panel)</> : "La dirección de la cuenta se genera a partir del nombre."}
                </p>
              </div>
              <div>
                <FieldLabel>Icono</FieldLabel>
                <label className="flex h-[46px] cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-border px-3 transition-colors hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-brand-500/10">
                  {iconPreview ? <img src={iconPreview} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <Upload className="h-4 w-4 text-muted-foreground" />}
                  <span className="text-sm font-semibold text-brand-700 dark:text-brand-200">{iconPreview ? "Cambiar" : "Subir (PNG/JPG)"}</span>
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
            </div>

            <div className="grid gap-6 border-t border-border pt-5 sm:grid-cols-2">
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Propietario</p>
                <div>
                  <FieldLabel>Correo</FieldLabel>
                  <input
                    type="email"
                    className={cn(inputBase, !emailOk && "border-red-400")}
                    value={form.ownerEmail}
                    onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                    placeholder="propietario@empresa.com"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">Recibe una invitación para definir su contraseña. Puedes dejarlo vacío e invitarlo después.</p>
                </div>
                <div>
                  <FieldLabel>Nombre (opcional)</FieldLabel>
                  <input className={inputBase} value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} placeholder="Nombre completo" />
                </div>
              </div>
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Configuración</p>
                <div>
                  <FieldLabel>Cupo de usuarios</FieldLabel>
                  <NumberField className={inputBase} decimals={0} min={1} max={1000} value={form.maxAgents} onChange={(v) => setForm({ ...form, maxAgents: v })} />
                  <p className="mt-1 text-xs text-muted-foreground">Personas que pueden tener acceso (activas o invitadas).</p>
                </div>
                <SwitchRow label="Cuenta de desarrollo" hint="Envía los webhooks al entorno de desarrollo" checked={form.isDev} onChange={(v) => setForm({ ...form, isDev: v })} />
              </div>
            </div>

            <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
              <div>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Créditos mensuales</p>
                <NumberField className={inputBase} decimals={0} min={0} value={form.monthlyCredits} onChange={(v) => setForm({ ...form, monthlyCredits: v })} />
                <p className="mt-1 text-xs text-muted-foreground">Se entregan al inicio de cada mes. 0 si la cuenta comprará un plan.</p>
              </div>
              <div className="sm:pt-7">
                <SwitchRow label="Acumular créditos" hint="Los no usados pasan al mes siguiente" checked={form.rollover} onChange={(v) => setForm({ ...form, rollover: v })} />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
            <button type="button" className={btnSecondary} onClick={onClose} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary} disabled={!canSave}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Crear cuenta
            </button>
          </div>
        </form>
      </ModalShell>
      <AnimatePresence>
        {cropper && (
          <ImageCropper
            imageSrc={cropper.src}
            fileName={cropper.name}
            aspect={1}
            title="Recortar icono"
            onCropComplete={(f: File) => {
              setIcon(f);
              setIconPreview(URL.createObjectURL(f));
              setCropper(null);
            }}
            onCancel={() => setCropper(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
