import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BadgePercent, CheckCircle2, Coins, CreditCard, Gauge, Layers, Loader2, Pencil, Plug, Plus, Star, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ProviderSettings } from "@/components/admin/ProviderSettings";
import { ConsumptionSettings } from "@/components/admin/ConsumptionSettings";
import { CreditSettings } from "@/components/admin/CreditSettings";
import { toast } from "sonner";
import { NumberField } from "@/components/ui/number-field";
import {
  BILLING_PERIODS,
  PERIOD_LABELS,
  adminCreatePlan,
  adminListPlans,
  adminSetDiscounts,
  adminUpdatePlan,
  formatCop,
  formatUsd,
  quotePrice,
  type AdminPlansResponse,
  type PeriodDiscounts,
  type SubscriptionPlan,
} from "@/services/subscriptions";

const SECTIONS = [
  { id: "planes", label: "Planes", icon: Layers },
  { id: "creditos", label: "Créditos", icon: Coins },
  { id: "consumos", label: "Consumos", icon: Gauge },
  { id: "proveedores", label: "Proveedores", icon: Plug },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
const isSection = (v: string | null): v is SectionId => SECTIONS.some((s) => s.id === v);

const fieldClass =
  "w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";
const labelClass = "block text-sm font-medium text-foreground mb-1.5";

type PlanForm = {
  id?: string;
  key: string;
  name: string;
  description: string;
  perks: string;
  priceUsd: number | null;
  creditsPerMonth: number | null;
  maxUsers: number | null;
  extraUserPriceUsd: number | null;
  sortOrder: number | null;
  isActive: boolean;
  isPopular: boolean;
};

const emptyForm = (sortOrder: number): PlanForm => ({
  key: "",
  name: "",
  description: "",
  perks: "",
  priceUsd: null,
  creditsPerMonth: null,
  maxUsers: null,
  extraUserPriceUsd: null,
  sortOrder,
  isActive: true,
  isPopular: false,
});

const toForm = (p: SubscriptionPlan): PlanForm => ({ ...p, perks: (p.perks ?? []).join("\n") });

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 p-3">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-brand-600" : "bg-gray-300 dark:bg-gray-600"}`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-card shadow-sm transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
      </button>
    </div>
  );
}

/** Configuración general de la plataforma (superadmin). Por ahora: planes, descuentos y pagos. */
export function AdminSettings() {
  // La sección va en la URL (?seccion=proveedores) para poder enlazarla y no perderla al recargar.
  const [params, setParams] = useSearchParams();
  const section: SectionId = isSection(params.get("seccion")) ? (params.get("seccion") as SectionId) : "planes";
  const setSection = (id: SectionId) => setParams(id === "planes" ? {} : { seccion: id }, { replace: true });
  const [data, setData] = useState<AdminPlansResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [discounts, setDiscounts] = useState<Record<string, number | null>>({});
  const [savingDiscounts, setSavingDiscounts] = useState(false);
  const [form, setForm] = useState<PlanForm | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminListPlans();
      setData(res);
      setDiscounts({ ...res.discounts });
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const savedDiscounts = data?.discounts;
  const effectiveDiscounts = useMemo(
    () => Object.fromEntries(BILLING_PERIODS.map((p) => [p, discounts[p] ?? 0])) as PeriodDiscounts,
    [discounts],
  );
  const discountsDirty = !!savedDiscounts && BILLING_PERIODS.some((p) => (discounts[p] ?? 0) !== savedDiscounts[p]);

  async function saveDiscounts() {
    setSavingDiscounts(true);
    try {
      const next = await adminSetDiscounts({ quarterly: effectiveDiscounts.quarterly, semiannual: effectiveDiscounts.semiannual, annual: effectiveDiscounts.annual });
      setData((d) => (d ? { ...d, discounts: next } : d));
      setDiscounts({ ...next });
      toast.success("Descuentos guardados");
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setSavingDiscounts(false);
    }
  }

  const formValid =
    !!form &&
    /^[a-z0-9-]{2,40}$/.test(form.key) &&
    form.name.trim().length >= 2 &&
    form.priceUsd != null &&
    form.extraUserPriceUsd != null &&
    form.creditsPerMonth != null &&
    form.maxUsers != null &&
    form.maxUsers >= 1;

  async function savePlan() {
    if (!form || !formValid) return;
    setSavingPlan(true);
    const body = {
      key: form.key,
      name: form.name.trim(),
      description: form.description.trim(),
      perks: form.perks.split("\n").map((p) => p.trim()).filter(Boolean),
      priceUsd: form.priceUsd!,
      creditsPerMonth: form.creditsPerMonth!,
      maxUsers: form.maxUsers!,
      extraUserPriceUsd: form.extraUserPriceUsd!,
      sortOrder: form.sortOrder ?? 0,
      isActive: form.isActive,
      isPopular: form.isPopular,
    };
    try {
      if (form.id) await adminUpdatePlan(form.id, body);
      else await adminCreatePlan(body);
      toast.success(form.id ? "Plan actualizado" : "Plan creado");
      setForm(null);
      await load();
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setSavingPlan(false);
    }
  }

  const plans = data?.plans ?? [];
  const rate = data?.rate;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Configuración</h1>
        <p className="mt-1 text-sm text-muted-foreground">Planes, créditos, consumos y proveedores de la plataforma.</p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1, ease: "easeOut" }}
        className="py-4 flex-1 min-h-0 overflow-auto"
      >
        <div className="flex flex-col gap-6 lg:flex-row">
          <nav className="flex shrink-0 gap-1 overflow-x-auto lg:w-56 lg:flex-col lg:self-start lg:rounded-3xl lg:border lg:border-border lg:bg-card lg:p-2 lg:shadow-sm" aria-label="Secciones de configuración">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={section === id ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-colors lg:w-full ${section === id ? "bg-brand-600 text-white shadow-md shadow-brand-600/20" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </nav>

          <div className="min-w-0 flex-1 space-y-6">
            {section === "proveedores" ? (
              <ProviderSettings />
            ) : section === "consumos" ? (
              <ConsumptionSettings />
            ) : section === "creditos" ? (
              <CreditSettings />
            ) : loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
              </div>
            ) : (
              <>
                {/* Pagos y tasa */}
                <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-muted-foreground" /> Pagos
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">Mercado Pago</p>
                      {data?.payments.configured ? (
                        <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-green-600">
                          <CheckCircle2 className="h-4 w-4" /> Configurado{data.payments.sandbox ? " (modo prueba)" : ""}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm font-medium text-amber-600">Sin configurar: completa MERCADOPAGO_ACCESS_TOKEN en el .env del backend</p>
                      )}
                    </div>
                    <div className="rounded-lg border border-border bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">Tasa USD → COP (automática al pagar)</p>
                      {rate ? (
                        <p className="mt-1 text-sm font-medium text-foreground">
                          1 USD = {formatCop(rate.copPerUsd)}{" "}
                          <span className="font-normal text-muted-foreground">
                            · {rate.source === "trm" ? "TRM oficial" : rate.source === "open-er-api" ? "open.er-api.com" : "última tasa guardada"} del {rate.asOf}
                          </span>
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-amber-600">No se pudo consultar la tasa ahora</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Descuentos */}
                <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <BadgePercent className="h-4 w-4 text-muted-foreground" /> Descuento por período
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">Se aplica al precio mensual de todos los planes. El mensual no tiene descuento.</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    {(["quarterly", "semiannual", "annual"] as const).map((p) => (
                      <div key={p}>
                        <label htmlFor={`disc-${p}`} className={labelClass}>
                          {PERIOD_LABELS[p]} (%)
                        </label>
                        <NumberField id={`disc-${p}`} decimals={2} min={0} max={90} value={discounts[p] ?? null} onChange={(v) => setDiscounts((d) => ({ ...d, [p]: v }))} className={fieldClass} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={saveDiscounts}
                      disabled={!discountsDirty || savingDiscounts}
                      className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      {savingDiscounts && <Loader2 className="h-4 w-4 animate-spin" />} Guardar descuentos
                    </button>
                  </div>
                </div>

                {/* Planes */}
                <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <Layers className="h-4 w-4 text-muted-foreground" /> Planes
                      </h3>
                      <p className="mt-1 text-xs text-muted-foreground">Precio por cuenta en USD. Cada plan incluye un número de usuarios y permite comprar usuarios adicionales.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForm(emptyForm((plans.at(-1)?.sortOrder ?? 0) + 1))}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700"
                    >
                      <Plus className="h-3.5 w-3.5" /> Nuevo plan
                    </button>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3 font-medium">Plan</th>
                          <th className="py-2 pr-3 font-medium">Usuarios</th>
                          <th className="py-2 pr-3 font-medium">Créditos / mes</th>
                          <th className="py-2 pr-3 font-medium">Usuario adicional</th>
                          {BILLING_PERIODS.map((p) => (
                            <th key={p} className="py-2 pr-3 font-medium">
                              {PERIOD_LABELS[p]}
                              {effectiveDiscounts[p] ? <span className="ml-1 text-green-600">-{effectiveDiscounts[p]}%</span> : null}
                            </th>
                          ))}
                          <th className="py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {plans.map((plan) => (
                          <tr key={plan.id} className={`border-b border-border last:border-0 ${plan.isActive ? "" : "opacity-50"}`}>
                            <td className="py-3 pr-3">
                              <p className="flex items-center gap-1.5 font-medium text-foreground">
                                {plan.name}
                                {plan.isPopular && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="Más popular" />}
                                {!plan.isActive && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Inactivo</span>}
                              </p>
                              <p className="text-xs text-muted-foreground">/{plan.key}</p>
                            </td>
                            <td className="py-3 pr-3">{plan.maxUsers}</td>
                            <td className="py-3 pr-3">{plan.creditsPerMonth.toLocaleString("es-CO")}</td>
                            <td className="py-3 pr-3">{formatUsd(plan.extraUserPriceUsd)} / mes</td>
                            {BILLING_PERIODS.map((p) => {
                              const q = quotePrice(plan, p, 0, effectiveDiscounts);
                              return (
                                <td key={p} className="py-3 pr-3">
                                  <p className="font-medium text-foreground">{formatUsd(q.totalUsd)}</p>
                                  {q.months > 1 && <p className="text-xs text-muted-foreground">{formatUsd(q.perMonthUsd)} / mes</p>}
                                </td>
                              );
                            })}
                            <td className="py-3 text-right">
                              <button type="button" onClick={() => setForm(toForm(plan))} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Editar ${plan.name}`}>
                                <Pencil className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {discountsDirty && <p className="mt-2 text-xs text-amber-600">Los precios de la tabla usan los descuentos sin guardar.</p>}
                </div>
              </>
            )}
          </div>
        </div>
      </motion.div>

      <AnimatePresence>
        {form && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
            onClick={() => !savingPlan && setForm(null)}
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                void savePlan();
              }}
              className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-3xl bg-card shadow-2xl border border-border"
            >
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <h3 className="text-lg font-extrabold text-foreground tracking-tight">{form.id ? `Editar ${form.name}` : "Nuevo plan"}</h3>
                <button type="button" onClick={() => setForm(null)} className="text-muted-foreground" aria-label="Cerrar">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-4 overflow-y-auto p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="plan-name" className={labelClass}>Nombre</label>
                    <input id="plan-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={60} className={fieldClass} />
                  </div>
                  <div>
                    <label htmlFor="plan-key" className={labelClass}>Identificador</label>
                    <input
                      id="plan-key"
                      value={form.key}
                      onChange={(e) => setForm({ ...form, key: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                      maxLength={40}
                      placeholder="basico"
                      className={fieldClass}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="plan-desc" className={labelClass}>Descripción</label>
                  <input id="plan-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={200} className={fieldClass} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="plan-price" className={labelClass}>Precio mensual (USD)</label>
                    <NumberField id="plan-price" decimals={2} min={0} value={form.priceUsd} onChange={(v) => setForm({ ...form, priceUsd: v })} className={fieldClass} />
                  </div>
                  <div>
                    <label htmlFor="plan-credits" className={labelClass}>Créditos por mes</label>
                    <NumberField id="plan-credits" decimals={0} min={0} value={form.creditsPerMonth} onChange={(v) => setForm({ ...form, creditsPerMonth: v })} className={fieldClass} />
                  </div>
                  <div>
                    <label htmlFor="plan-users" className={labelClass}>Usuarios incluidos</label>
                    <NumberField id="plan-users" decimals={0} min={1} max={1000} value={form.maxUsers} onChange={(v) => setForm({ ...form, maxUsers: v })} className={fieldClass} />
                  </div>
                  <div>
                    <label htmlFor="plan-extra" className={labelClass}>Usuario adicional (USD / mes)</label>
                    <NumberField id="plan-extra" decimals={2} min={0} value={form.extraUserPriceUsd} onChange={(v) => setForm({ ...form, extraUserPriceUsd: v })} className={fieldClass} />
                  </div>
                </div>
                <div>
                  <label htmlFor="plan-perks" className={labelClass}>Beneficios (uno por línea)</label>
                  <textarea id="plan-perks" rows={3} value={form.perks} onChange={(e) => setForm({ ...form, perks: e.target.value })} className={fieldClass} />
                </div>
                <div>
                  <label htmlFor="plan-order" className={labelClass}>Orden</label>
                  <NumberField id="plan-order" decimals={0} min={0} max={1000} value={form.sortOrder} onChange={(v) => setForm({ ...form, sortOrder: v })} className={fieldClass} />
                </div>
                <Toggle checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Activo" hint="Se muestra en el sitio web y se puede comprar" />
                <Toggle checked={form.isPopular} onChange={(v) => setForm({ ...form, isPopular: v })} label="Más popular" hint="Se destaca en el sitio web" />
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
                <button type="button" onClick={() => setForm(null)} className="rounded-full px-5 py-2.5 text-sm text-muted-foreground hover:bg-muted">
                  Cancelar
                </button>
                <button type="submit" disabled={!formValid || savingPlan} className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30">
                  {savingPlan && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
