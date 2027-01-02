import { useEffect, useState } from "react";
import { Bot, Loader2, Mail, Phone, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { ModalShell } from "@/components/form-ui";
import { ModelSelector } from "@/components/ModelSelector";
import { NumberField } from "@/components/ui/number-field";
import { btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import { api } from "@/services/api";
import { apiErrorText } from "@/services/people";

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

const ACTIONS = [
  { action: "sms", label: "Envío SMS", icon: Smartphone },
  { action: "whatsapp_utility", label: "WhatsApp · Utilidad", icon: WhatsAppIcon },
  { action: "whatsapp_marketing", label: "WhatsApp · Marketing", icon: WhatsAppIcon },
  { action: "whatsapp_authentication", label: "WhatsApp · Autenticación", icon: WhatsAppIcon },
  { action: "call", label: "Llamada", icon: Phone },
  { action: "email", label: "Email", icon: Mail },
  { action: "ai_input_tokens", label: "IA · 1M tokens de entrada", icon: Bot },
  { action: "ai_output_tokens", label: "IA · 1M tokens de salida", icon: Bot },
];

/** Costos de consumo propios de la cuenta. Vacío = usa el valor global de la plataforma. */
export function AccountCostsModal({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [global, setGlobal] = useState<Record<string, number>>({});
  const [costs, setCosts] = useState<Record<string, number | null>>({});
  const [initial, setInitial] = useState<Record<string, number | null>>({});
  const [model, setModel] = useState("");
  const [initialModel, setInitialModel] = useState("");

  useEffect(() => {
    Promise.all([
      api.get<{ action: string; cost: number }[]>("/billing/config/costs"),
      api.get<{ action: string; cost: number }[]>(`/billing/config/tenant-costs/${tenantId}`),
      api.get<{ model: string }>(`/billing/config/tenant-costs/${tenantId}/default-model`),
    ])
      .then(([g, t, m]) => {
        setGlobal(Object.fromEntries(g.data.map((c) => [c.action, c.cost])));
        const own = Object.fromEntries(t.data.filter((c) => c.action !== "__config_default_model").map((c) => [c.action, c.cost]));
        setCosts(own);
        setInitial(own);
        setModel(m.data.model || "");
        setInitialModel(m.data.model || "");
      })
      .catch((err) => toast.error(apiErrorText(err, "No se pudieron cargar los consumos")))
      .finally(() => setLoading(false));
  }, [tenantId]);

  const save = async () => {
    setSaving(true);
    try {
      // Solo se envía lo que cambió.
      for (const { action } of ACTIONS) {
        const now = costs[action] ?? null;
        if (now !== (initial[action] ?? null)) await api.post(`/billing/config/tenant-costs/${tenantId}`, { action, cost: now });
      }
      if (model !== initialModel) await api.post(`/billing/config/tenant-costs/${tenantId}/default-model`, { model: model || "" });
      toast.success("Consumos guardados");
      onClose();
    } catch (err) {
      toast.error(apiErrorText(err, "No se pudieron guardar los consumos"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Consumos de la cuenta" onClose={onClose} busy={saving} wide>
      <div className="space-y-4 px-6 py-5">
        <p className="text-sm text-muted-foreground">Créditos que se descuentan por cada uso. Deja un campo vacío para usar el valor general de la plataforma.</p>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {ACTIONS.map(({ action, label, icon: Icon }) => (
                <div key={action} className="flex items-center gap-3 rounded-2xl border border-border bg-muted/40 px-3 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{label}</p>
                    <p className="text-[11px] text-muted-foreground">General: {global[action] ?? "—"}</p>
                  </div>
                  <NumberField
                    aria-label={`Costo de ${label}`}
                    decimals={4}
                    min={0}
                    value={costs[action] ?? null}
                    placeholder={global[action]?.toString() ?? "0"}
                    onChange={(v) => setCosts((c) => ({ ...c, [action]: v }))}
                    className="w-24 rounded-xl border border-border bg-background px-3 py-2 text-center text-sm font-semibold text-foreground focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
                  />
                </div>
              ))}
            </div>
            <div className="border-t border-border pt-4">
              <p className="mb-1.5 text-xs font-semibold text-foreground">Modelo de IA de la cuenta</p>
              <ModelSelector value={model} onChange={setModel} />
              <p className="mt-1 text-[11px] text-muted-foreground">Vacío = usa el modelo general.</p>
            </div>
          </>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
        <button type="button" className={btnSecondary} onClick={onClose} disabled={saving}>
          Cancelar
        </button>
        <button type="button" className={btnPrimary} onClick={save} disabled={saving || loading}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
        </button>
      </div>
    </ModalShell>
  );
}
