import { NumberTextField } from "@/components/ui/number-field";
import { useState, useEffect, useRef } from "react";
import { X, Loader2, Plus, UserPlus, ChevronDown } from "lucide-react";
import { motion } from "framer-motion";
import { createClient, getCustomFields } from "@/services/api";
import type { CustomField } from "@/services/api";
import { ATTRIBUTION_FIELD_KEYS } from "@/lib/attribution-fields";
import { groupIcon, groupLabel, sortGroupKeys } from "@/lib/field-groups";

interface Props {
  tenantId: string;
  onClose: () => void;
  onCreated: () => void;
}

// System fields that map to top-level createClient payload keys
const SYSTEM_PAYLOAD_KEYS: Record<string, string> = {
  firstName: "firstName",
  lastName: "lastName",
  phone: "phone",
  email: "email",
  status: "status",
  channelSource: "channelSource",
  tags: "tags",
  countryCode: "countryCode",
  documentType: "documentType",
  documentNumber: "documentNumber",
  gender: "gender",
  birthDate: "birthDate",
  city: "city",
  region: "region",
  source: "source",
  score: "score",
};

// Fields to skip in the form (auto-managed)
const SKIP_FIELDS = new Set(["fullName", "lastContactAt", "lastActivityAt", "optInWhatsapp", "optInEmail", "assignedTo", ...ATTRIBUTION_FIELD_KEYS]);

export function NewRecordModal({ tenantId, onClose, onCreated }: Props) {
  const [allFields, setAllFields] = useState<CustomField[]>([]);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getCustomFields(tenantId).then((fields) => {
      setAllFields(fields.filter((f) => f.fieldType !== "computed" && !SKIP_FIELDS.has(f.fieldKey)));
      // Set default values
      const defaults: Record<string, string> = {};
      for (const f of fields) {
        if (f.defaultValue) defaults[f.fieldKey] = f.defaultValue;
      }
      if (!defaults.status) defaults.status = "lead";
      setFormData(defaults);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [tenantId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  function setValue(key: string, value: string) {
    setFormData((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    const hasData = Object.values(formData).some((v) => v.trim());
    if (!hasData) {
      setError("Ingresa al menos un campo para crear el registro.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload: any = { tenantId };
      const customData: Record<string, any> = {};

      for (const [key, val] of Object.entries(formData)) {
        if (!val.trim()) continue;
        if (SYSTEM_PAYLOAD_KEYS[key]) {
          if (key === "tags") {
            payload.tags = val.split(",").map((t) => t.trim()).filter(Boolean);
          } else if (key === "score") {
            payload.score = Number(val);
          } else {
            payload[SYSTEM_PAYLOAD_KEYS[key]] = val.trim();
          }
        } else {
          customData[key] = val.trim();
        }
      }

      if (Object.keys(customData).length > 0) payload.customData = customData;
      await createClient(payload);
      onCreated();
    } catch (err: any) {
      const backendMsg = err?.response?.data?.message;
      setError(
        typeof backendMsg === "string" && backendMsg
          ? backendMsg
          : "Error al crear el registro. Intenta de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  }

  // Group fields
  const grouped: Record<string, CustomField[]> = {};
  for (const f of allFields) {
    const g = f.fieldGroup || "general";
    if (!grouped[g]) grouped[g] = [];
    grouped[g].push(f);
  }
  const groupKeys = sortGroupKeys(Object.keys(grouped));
  const hasRequired = allFields.some((f) => f.isRequired);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.15, ease: "easeIn" } }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="nuevo-contacto-titulo"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
      >
        {/* Encabezado */}
        <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-brand-800 to-brand-900 px-6 py-5 text-white">
          <span className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-accent-400/20 blur-3xl" />
          <div className="relative flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-400 text-brand-900 shadow-lg shadow-accent-500/30">
                <UserPlus className="h-5 w-5" />
              </span>
              <div>
                <h3 id="nuevo-contacto-titulo" className="text-xl font-extrabold tracking-tight">Nuevo contacto</h3>
                <p className="mt-0.5 text-sm text-brand-200">Completa la información del contacto. Solo hace falta un dato para crearlo.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="Cerrar"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Formulario */}
        <form id="nuevo-contacto-form" onSubmit={handleSubmit} autoComplete="off" className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-muted/30 px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
            </div>
          ) : (
            groupKeys.map((group) => {
              const Icon = groupIcon(group);
              return (
                <section key={group} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                  <h4 className="mb-4 flex items-center gap-2.5 text-sm font-extrabold text-foreground">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {groupLabel(group)}
                  </h4>
                  <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
                    {grouped[group].map((field) => (
                      <FieldInput
                        key={field.id}
                        field={field}
                        value={formData[field.fieldKey] || ""}
                        onChange={(val) => setValue(field.fieldKey, val)}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}

          {error && (
            <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}
        </form>

        {/* Pie */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-6 py-4">
          <p className="text-xs text-muted-foreground">{hasRequired ? "Los campos marcados con * son obligatorios." : "Podrás completar o editar los datos después."}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="nuevo-contacto-form"
              disabled={saving || loading}
              className="flex items-center gap-2 rounded-full bg-accent-400 px-6 py-2.5 text-sm font-bold text-brand-900 shadow-lg shadow-accent-500/30 transition hover:-translate-y-0.5 hover:bg-accent-300 disabled:opacity-60 disabled:hover:translate-y-0"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {saving ? "Guardando..." : "Crear contacto"}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function FieldInput({ field, value, onChange }: { field: CustomField; value: string; onChange: (val: string) => void }) {
  const isSelect = field.fieldType === "select" && field.options && field.options.length > 0;
  const isBoolean = field.fieldType === "boolean";
  const isDate = field.fieldType === "date";
  const isNumber = field.fieldType === "number";

  if (isSelect) {
    return (
      <div>
        <label className="mb-1.5 block text-xs font-semibold text-foreground">
          {field.fieldLabel}{field.isRequired && <span className="ml-0.5 text-accent-600">*</span>}
        </label>
        <SelectInput value={value} onChange={onChange} options={field.options!} placeholder="Seleccionar..." />
      </div>
    );
  }

  if (isBoolean) {
    return (
      <div className="flex h-11 items-center justify-between self-end rounded-xl border border-border bg-background px-3.5">
        <label className="text-sm font-semibold text-foreground">
          {field.fieldLabel}{field.isRequired && <span className="ml-0.5 text-accent-600">*</span>}
        </label>
        <button
          type="button"
          onClick={() => onChange(value === "true" ? "false" : "true")}
          className={`relative w-9 h-5 rounded-full transition-colors ${value === "true" ? "bg-brand-600" : "bg-gray-300 dark:bg-gray-600"}`}
        >
          <span className={`absolute top-[2px] left-[2px] w-4 h-4 rounded-full bg-white shadow transition-transform ${value === "true" ? "translate-x-4" : ""}`} />
        </button>
      </div>
    );
  }

  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-foreground">
        {field.fieldLabel}{field.isRequired && <span className="ml-0.5 text-accent-600">*</span>}
      </label>
      <>
        {isNumber ? (
          <NumberTextField
            value={value}
            onChange={onChange}
            placeholder={field.validations?.placeholder || ""}
            className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground transition-all hover:border-brand-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
          />
        ) : (
          <input
            type={isDate ? "date" : "text"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.validations?.placeholder || ""}
            className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground transition-all hover:border-brand-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
          />
        )}
      </>
    </div>
  );
}

function SelectInput({ value, onChange, options, placeholder }: { value: string; onChange: (val: string) => void; options: string[]; placeholder: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`flex h-11 w-full items-center justify-between rounded-xl border bg-background px-3.5 text-left text-sm text-foreground transition-all ${open ? "border-brand-500 ring-4 ring-brand-500/15" : "border-border hover:border-brand-300"}`}
      >
        <span className={value ? "text-foreground" : "text-muted-foreground"}>{value || placeholder}</span>
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-56 overflow-auto rounded-xl border border-border bg-popover py-1.5 text-popover-foreground shadow-xl">
          <button
            type="button"
            onClick={() => { onChange(""); setOpen(false); }}
            className={`w-full px-3 py-2 text-sm text-left transition-colors ${!value ? "bg-muted text-muted-foreground italic" : "text-muted-foreground hover:bg-muted"}`}
          >
            {placeholder}
          </button>
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => { onChange(opt); setOpen(false); }}
              className={`w-full px-3 py-2 text-sm text-left transition-colors capitalize ${value === opt ? "bg-brand-50 text-brand-700 dark:bg-brand-700 dark:text-brand-100 font-medium" : "text-foreground hover:bg-muted"}`}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
