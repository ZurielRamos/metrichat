import { useState, useEffect } from "react";
import { Plus, UserPlus } from "lucide-react";
import { createClient, getCustomFields } from "@/services/api";
import type { CustomField } from "@/services/api";
import { ATTRIBUTION_FIELD_KEYS } from "@/lib/attribution-fields";
import { DEFAULT_CONTACT_COUNTRY_CODE } from "@/lib/phoneCountries";
import { RecordFormModal } from "./RecordFormModal";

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
  const [duplicateOf, setDuplicateOf] = useState<{ id: string; name: string } | null>(null);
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
      // Indicativo propuesto para el teléfono; se puede cambiar en el selector.
      if (!defaults.countryCode) defaults.countryCode = DEFAULT_CONTACT_COUNTRY_CODE;
      setFormData(defaults);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [tenantId]);

  function setValue(key: string, value: string) {
    setFormData((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    // El indicativo propuesto no cuenta como dato si no hay teléfono.
    const hasData = Object.entries(formData).some(([k, v]) => v.trim() && !(k === "countryCode" && !formData.phone?.trim()));
    if (!hasData) {
      setError("Ingresa al menos un campo para crear el registro.");
      return;
    }
    if (formData.phone?.trim() && !formData.countryCode?.trim()) {
      setError("Elige el indicativo del país del teléfono.");
      return;
    }
    setSaving(true);
    setError("");
    setDuplicateOf(null);
    try {
      const payload: any = { tenantId };
      const customData: Record<string, any> = {};

      for (const [key, val] of Object.entries(formData)) {
        if (!val.trim()) continue;
        if (key === "countryCode" && !formData.phone?.trim()) continue;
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
      // 409: ya hay otro contacto con ese teléfono o email; se ofrece abrirlo.
      const dup = err?.response?.data;
      setDuplicateOf(dup?.existingId ? { id: dup.existingId, name: dup.existingName || "el contacto" } : null);
      setError(
        typeof backendMsg === "string" && backendMsg
          ? backendMsg
          : "Error al crear el registro. Intenta de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <RecordFormModal
      formId="nuevo-contacto"
      title="Nuevo contacto"
      subtitle="Completa la información del contacto. Solo hace falta un dato para crearlo."
      icon={UserPlus}
      submitIcon={Plus}
      submitLabel="Crear contacto"
      fields={allFields}
      values={formData}
      onChange={setValue}
      onSubmit={handleSubmit}
      onClose={onClose}
      loading={loading}
      saving={saving}
      error={error}
      duplicateOf={duplicateOf}
    />
  );
}
