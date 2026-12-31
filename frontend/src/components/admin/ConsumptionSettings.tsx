import { useEffect, useMemo, useState, type ElementType } from "react";
import { Bot, Gauge, Loader2, Mail, MessageSquare, Phone, RotateCcw, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/services/api";
import { NumberField } from "@/components/ui/number-field";
import { ModelSelector } from "@/components/ModelSelector";
import { Pill, SectionCard } from "@/components/ui/module-ui";
import { cn } from "@/lib/utils";

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

interface CreditCost {
  id: string;
  action: string;
  label: string;
  cost: number;
  isActive: boolean;
}

type ActionDef = { action: string; label: string; hint: string; unit: string; icon: ElementType; tint: string };

/** Acciones que consumen créditos, agrupadas como se cobran. */
const GROUPS: { title: string; description: string; icon: ElementType; actions: ActionDef[] }[] = [
  {
    title: "Mensajería y llamadas",
    description: "Créditos que se descuentan por cada envío o llamada.",
    icon: MessageSquare,
    actions: [
      { action: "sms", label: "Envío SMS", hint: "Por cada SMS enviado", unit: "por SMS", icon: MessageSquare, tint: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400" },
      { action: "whatsapp_utility", label: "WhatsApp · Utilidad", hint: "Plantillas de utilidad (confirmaciones, avisos)", unit: "por mensaje", icon: WhatsAppIcon, tint: "bg-green-50 text-green-600 dark:bg-green-500/15 dark:text-green-400" },
      { action: "whatsapp_marketing", label: "WhatsApp · Marketing", hint: "Plantillas de marketing (campañas, promociones)", unit: "por mensaje", icon: WhatsAppIcon, tint: "bg-green-50 text-green-600 dark:bg-green-500/15 dark:text-green-400" },
      { action: "whatsapp_authentication", label: "WhatsApp · Autenticación", hint: "Plantillas de códigos de verificación", unit: "por mensaje", icon: WhatsAppIcon, tint: "bg-green-50 text-green-600 dark:bg-green-500/15 dark:text-green-400" },
      { action: "call", label: "Llamada", hint: "Por cada llamada automática", unit: "por llamada", icon: Phone, tint: "bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400" },
      { action: "email", label: "Email", hint: "Por cada email enviado", unit: "por email", icon: Mail, tint: "bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400" },
    ],
  },
  {
    title: "Inteligencia artificial",
    description: "Créditos por cada millón de tokens que usa la IA de los flujos.",
    icon: Bot,
    actions: [
      { action: "ai_input_tokens", label: "Tokens de entrada", hint: "Lo que se le envía al modelo", unit: "por 1M tokens", icon: Bot, tint: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400" },
      { action: "ai_output_tokens", label: "Tokens de salida", hint: "Lo que responde el modelo", unit: "por 1M tokens", icon: Bot, tint: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400" },
    ],
  },
];
const ALL_ACTIONS = GROUPS.flatMap((g) => g.actions);

/**
 * Costos globales en créditos de cada acción y modelo de IA por defecto. Cada cuenta puede
 * tener sus propios valores desde su detalle; si no, usa estos.
 */
export function ConsumptionSettings() {
  const [loading, setLoading] = useState(true);
  const [costs, setCosts] = useState<Record<string, number | null>>({});
  const [saved, setSaved] = useState<Record<string, number | null>>({});
  const [model, setModel] = useState("");
  const [savedModel, setSavedModel] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      api.get<CreditCost[]>("/billing/config/costs").then(({ data }) => Object.fromEntries(data.map((c) => [c.action, c.cost]))),
      api.get<{ model: string }>("/billing/config/default-model").then(({ data }) => data.model).catch(() => ""),
    ])
      .then(([map, m]) => {
        setCosts(map);
        setSaved(map);
        setModel(m);
        setSavedModel(m);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const changed = useMemo(() => ALL_ACTIONS.filter((a) => (costs[a.action] ?? null) !== (saved[a.action] ?? null)), [costs, saved]);
  const invalid = changed.filter((a) => !(Number(costs[a.action]) > 0));
  const dirty = changed.length > 0 || model !== savedModel;

  async function save() {
    if (invalid.length > 0) return;
    setSaving(true);
    try {
      for (const a of changed) {
        await api.post("/billing/config/costs", { action: a.action, label: a.label, cost: costs[a.action] });
      }
      if (model && model !== savedModel) await api.post("/billing/config/default-model", { model });
      setSaved({ ...costs });
      setSavedModel(model);
      toast.success("Consumos guardados");
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionCard
        icon={Gauge}
        title="Consumos"
        description="Cuántos créditos se descuentan de la cuenta por cada acción. Son los valores globales: en el detalle de cada cuenta puedes poner valores propios para esa cuenta."
      >
        <div className="space-y-6">
          {GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-2.5 flex items-center gap-2">
                <group.icon className="h-4 w-4 text-muted-foreground" />
                <h4 className="text-sm font-bold text-foreground">{group.title}</h4>
                <span className="text-xs text-muted-foreground">· {group.description}</span>
              </div>
              <ul className="grid gap-2.5 lg:grid-cols-2">
                {group.actions.map((a) => {
                  const Icon = a.icon;
                  const isChanged = changed.includes(a);
                  const isInvalid = invalid.includes(a);
                  return (
                    <li
                      key={a.action}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 transition-colors",
                        isInvalid ? "border-red-300 dark:border-red-500/40" : isChanged ? "border-brand-300 dark:border-brand-500/40" : "border-border",
                      )}
                    >
                      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", a.tint)}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
                          {a.label}
                          {isChanged && !isInvalid && <Pill tone="brand" className="whitespace-nowrap">Sin guardar</Pill>}
                          {!isChanged && saved[a.action] == null && <Pill tone="warning" className="whitespace-nowrap">Sin definir</Pill>}
                        </p>
                        <p className={cn("text-xs", isInvalid ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
                          {isInvalid ? "Debe ser mayor que 0" : a.hint}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <NumberField
                          aria-label={`${a.label}: créditos ${a.unit}`}
                          decimals={4}
                          min={0}
                          value={costs[a.action] ?? null}
                          placeholder="—"
                          onChange={(v) => setCosts((prev) => ({ ...prev, [a.action]: v }))}
                          className="w-24 rounded-full border border-border bg-background px-3 py-2 text-center text-sm font-semibold text-foreground focus:border-transparent focus:outline-none focus:ring-2 focus:ring-brand-500"
                        />
                        <span className="w-20 text-[11px] leading-tight text-muted-foreground">créditos {a.unit}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon={Sparkles}
        title="Modelo de IA por defecto"
        description="El modelo de OpenRouter que usan los flujos con IA cuando no eligen uno propio."
        action={model !== savedModel ? <Pill tone="brand">Sin guardar</Pill> : undefined}
      >
        <div className="max-w-xl">
          <ModelSelector value={model} onChange={setModel} />
        </div>
      </SectionCard>

      {/* Barra de guardado: solo se activa con cambios. */}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card/95 px-5 py-3 shadow-lg backdrop-blur">
        <p className="text-sm text-muted-foreground">
          {dirty
            ? invalid.length > 0
              ? "Corrige los valores en rojo para poder guardar."
              : `${changed.length + (model !== savedModel ? 1 : 0)} ${changed.length + (model !== savedModel ? 1 : 0) === 1 ? "cambio" : "cambios"} sin guardar.`
            : "Todo guardado."}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCosts({ ...saved });
              setModel(savedModel);
            }}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4" /> Descartar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving || invalid.length > 0}
            className="inline-flex items-center gap-2 rounded-full bg-accent-400 px-6 py-2.5 text-sm font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar cambios
          </button>
        </div>
      </div>
    </div>
  );
}
