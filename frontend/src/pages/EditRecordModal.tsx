import { useState, useEffect } from "react";
import { Check, Pencil } from "lucide-react";
import { updateClient, getCustomFields } from "@/services/api";
import type { CustomField, ClientRecord } from "@/services/api";
import { ATTRIBUTION_FIELD_KEYS } from "@/lib/attribution-fields";
import { RecordFormModal } from "./RecordFormModal";

interface Props {
  tenantId: string;
  client: ClientRecord;
  onClose: () => void;
  onUpdated: (updated: ClientRecord) => void;
}


// System fields that map to top-level updateClient payload keys
const SYSTEM_PAYLOAD_KEYS: Record<string, string> = {
  firstName: "firstName",
  lastName: "lastName",
  company: "company",
  jobTitle: "jobTitle",
  phone: "phone",
  email: "email",
  website: "website",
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
  address: "address",
  source: "source",
  score: "score",
};

// Fields to skip in the form (auto-managed)
const SKIP_FIELDS = new Set(["fullName", "lastContactAt", "lastActivityAt", "optInWhatsapp", "optInEmail", "assignedTo", ...ATTRIBUTION_FIELD_KEYS]);

// Builds the initial form string values from the existing record.
function initialValue(field: CustomField, client: ClientRecord): string {
  const isSystem = !!SYSTEM_PAYLOAD_KEYS[field.fieldKey];
  const raw = isSystem
    ? (client as any)[field.fieldKey]
    : client.customData
      ? client.customData[field.fieldKey]
      : undefined;

  if (raw === null || raw === undefined) return "";
  if (field.fieldKey === "tags" && Array.isArray(raw)) return raw.join(", ");
  if (Array.isArray(raw)) return raw.join(", ");
  if (field.fieldType === "date" && typeof raw === "string") {
    // Normaliza a YYYY-MM-DD para el input date.
    const d = new Date(raw);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  if (typeof raw === "boolean") return raw ? "true" : "false";
  return String(raw);
}

export function EditRecordModal({ tenantId, client, onClose, onUpdated }: Props) {
  const [allFields, setAllFields] = useState<CustomField[]>([]);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [duplicateOf, setDuplicateOf] = useState<{ id: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getCustomFields(tenantId).then((fields) => {
      const usable = fields.filter((f) => f.fieldType !== "computed" && !SKIP_FIELDS.has(f.fieldKey));
      setAllFields(usable);
      const initial: Record<string, string> = {};
      for (const f of usable) {
        initial[f.fieldKey] = initialValue(f, client);
      }
      // El indicativo se edita junto al teléfono aunque el campo no esté en la lista de campos.
      initial.countryCode = client.countryCode ?? "";
      initial.phone = client.phone ?? "";
      setFormData(initial);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [tenantId, client]);

  function setValue(key: string, value: string) {
    setFormData((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (formData.phone?.trim() && !formData.countryCode?.trim()) {
      setError("Elige el indicativo del país del teléfono.");
      return;
    }
    setSaving(true);
    setError("");
    setDuplicateOf(null);
    try {
      const payload: any = {};
      const customData: Record<string, any> = { ...(client.customData || {}) };

      for (const [key, val] of Object.entries(formData)) {
        const trimmed = val.trim();
        if (SYSTEM_PAYLOAD_KEYS[key]) {
          if (key === "tags") {
            payload.tags = trimmed ? trimmed.split(",").map((t) => t.trim()).filter(Boolean) : [];
          } else if (key === "score") {
            payload.score = trimmed ? Number(trimmed) : 0;
          } else if (key === "countryCode" && !formData.phone?.trim()) {
            payload.countryCode = "";
          } else {
            payload[SYSTEM_PAYLOAD_KEYS[key]] = trimmed;
          }
        } else {
          customData[key] = trimmed;
        }
      }

      if (Object.keys(customData).length > 0) payload.customData = customData;
      const updated = await updateClient(client.id, payload);
      onUpdated(updated);
    } catch (err: any) {
      const backendMsg = err?.response?.data?.message;
      // 409: ya hay otro contacto con ese teléfono o email; se ofrece abrirlo.
      const dup = err?.response?.data;
      setDuplicateOf(dup?.existingId ? { id: dup.existingId, name: dup.existingName || "el contacto" } : null);
      setError(
        typeof backendMsg === "string" && backendMsg
          ? backendMsg
          : "Error al guardar los cambios. Intenta de nuevo.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <RecordFormModal
      formId="editar-contacto"
      title="Editar contacto"
      subtitle="Actualiza la información del contacto."
      icon={Pencil}
      submitIcon={Check}
      submitLabel="Guardar cambios"
      fields={allFields}
      values={formData}
      onChange={setValue}
      onSubmit={handleSubmit}
      onClose={onClose}
      loading={loading}
      saving={saving}
      error={error}
      duplicateOf={duplicateOf}
      footerNote="Los cambios quedan en la ficha del contacto."
    />
  );
}
