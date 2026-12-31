import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Coins, Loader2, Package, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { NumberField } from "@/components/ui/number-field";
import { formatUsd } from "@/services/subscriptions";
import {
  adminCreateCreditType,
  adminCreatePackage,
  adminCreditConfig,
  adminReorderCreditTypes,
  adminUpdateCreditType,
  adminUpdatePackage,
  formatCredits,
  type CreditPackage,
  type CreditType,
} from "@/services/credits";

const fieldClass =
  "w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";
const labelClass = "block text-sm font-medium text-foreground mb-1.5";

function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string; disabled?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 p-3 ${disabled ? "opacity-60" : ""}`}>
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-brand-600" : "bg-gray-300 dark:bg-gray-600"}`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-card shadow-sm transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
      </button>
    </div>
  );
}

function Modal({ title, onClose, onSubmit, busy, valid, children }: { title: string; onClose: () => void; onSubmit: () => void; busy: boolean; valid: boolean; children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm" onClick={() => !busy && onClose()}>
      <motion.form
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) onSubmit();
        }}
        className="flex max-h-[90vh] w-full max-w-md flex-col rounded-3xl bg-card shadow-2xl border border-border"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h3 className="text-lg font-extrabold text-foreground tracking-tight">{title}</h3>
          <button type="button" onClick={onClose} className="text-muted-foreground" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 overflow-y-auto p-6">{children}</div>
        <div className="flex justify-end gap-2 border-t border-border px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-full px-5 py-2.5 text-sm text-muted-foreground hover:bg-muted">
            Cancelar
          </button>
          <button type="submit" disabled={!valid || busy} className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}

type TypeForm = { key: string; name: string; description: string; expiresWithPlan: boolean; validityDays: number | null; isNew: boolean; isSystem: boolean; renewsMonthly: boolean };
type PackageForm = { id?: string; name: string; credits: number | null; priceUsd: number | null; creditTypeKey: string; isActive: boolean; sortOrder: number | null };

/** Configuración de créditos: conceptos con su prioridad de gasto, y paquetes de créditos. */
export function CreditSettings() {
  const [types, setTypes] = useState<CreditType[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingOrder, setSavingOrder] = useState(false);
  const [typeForm, setTypeForm] = useState<TypeForm | null>(null);
  const [pkgForm, setPkgForm] = useState<PackageForm | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const c = await adminCreditConfig();
      setTypes(c.types);
      setOrder(c.types.map((t) => t.key));
      setPackages(c.packages);
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const ordered = order.map((k) => types.find((t) => t.key === k)!).filter(Boolean);
  const orderDirty = order.join() !== types.map((t) => t.key).join();
  const move = (i: number, d: -1 | 1) =>
    setOrder((o) => {
      const next = [...o];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  const typeName = (key: string) => types.find((t) => t.key === key)?.name ?? key;

  async function saveOrder() {
    setSavingOrder(true);
    try {
      const next = await adminReorderCreditTypes(order);
      setTypes(next);
      setOrder(next.map((t) => t.key));
      toast.success("Prioridad guardada");
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setSavingOrder(false);
    }
  }

  async function saveType() {
    if (!typeForm) return;
    setBusy(true);
    const body = { name: typeForm.name.trim(), description: typeForm.description.trim(), expiresWithPlan: typeForm.expiresWithPlan, validityDays: typeForm.validityDays };
    try {
      if (typeForm.isNew) await adminCreateCreditType({ ...body, key: typeForm.key });
      else await adminUpdateCreditType(typeForm.key, body);
      toast.success(typeForm.isNew ? "Concepto creado" : "Concepto actualizado");
      setTypeForm(null);
      await load();
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setBusy(false);
    }
  }

  async function savePackage() {
    if (!pkgForm) return;
    setBusy(true);
    const body = { name: pkgForm.name.trim(), credits: pkgForm.credits!, priceUsd: pkgForm.priceUsd!, creditTypeKey: pkgForm.creditTypeKey, isActive: pkgForm.isActive, sortOrder: pkgForm.sortOrder ?? 0 };
    try {
      if (pkgForm.id) await adminUpdatePackage(pkgForm.id, body);
      else await adminCreatePackage(body);
      toast.success(pkgForm.id ? "Paquete actualizado" : "Paquete creado");
      setPkgForm(null);
      await load();
    } catch {
      /* el interceptor ya avisó */
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }

  const behavior = (t: CreditType) =>
    [
      t.renewsMonthly ? "Se reemplazan cada mes y vencen al terminar el plan" : t.expiresWithPlan ? "Vencen al terminar la prueba o el plan" : "Se mantienen de un mes a otro",
      t.validityDays ? `cada entrega vence a los ${t.validityDays} días` : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <>
      {/* Conceptos y prioridad */}
      <div className="bg-card rounded-xl border border-border p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Coins className="h-4 w-4 text-muted-foreground" /> Conceptos de crédito y prioridad de gasto
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">Cada crédito pertenece a un concepto. Al gastar se usa primero el concepto de arriba; dentro de un concepto, el lote que vence antes.</p>
          </div>
          <button
            type="button"
            onClick={() => setTypeForm({ key: "", name: "", description: "", expiresWithPlan: false, validityDays: null, isNew: true, isSystem: false, renewsMonthly: false })}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700"
          >
            <Plus className="h-3.5 w-3.5" /> Nuevo concepto
          </button>
        </div>
        <ol className="mt-4 space-y-2">
          {ordered.map((t, i) => (
            <li key={t.key} className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 p-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  {t.name}
                  <span className="text-xs font-normal text-muted-foreground">/{t.key}</span>
                  {t.renewsMonthly && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700 dark:bg-brand-700/30 dark:text-brand-100">
                      <RefreshCw className="h-3 w-3" /> Renovable
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{behavior(t)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30" aria-label={`Subir ${t.name}`}>
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === ordered.length - 1} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30" aria-label={`Bajar ${t.name}`}>
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setTypeForm({ key: t.key, name: t.name, description: t.description, expiresWithPlan: t.expiresWithPlan, validityDays: t.validityDays, isNew: false, isSystem: t.isSystem, renewsMonthly: t.renewsMonthly })}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                  aria-label={`Editar ${t.name}`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex items-center justify-end gap-3">
          {orderDirty && <span className="text-xs text-amber-600">Hay cambios en el orden sin guardar</span>}
          <button type="button" onClick={saveOrder} disabled={!orderDirty || savingOrder} className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
            {savingOrder && <Loader2 className="h-4 w-4 animate-spin" />} Guardar prioridad
          </button>
        </div>
      </div>

      {/* Paquetes */}
      <div className="bg-card rounded-xl border border-border p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Package className="h-4 w-4 text-muted-foreground" /> Paquetes de créditos
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">Recargas que las cuentas compran con Mercado Pago. Los créditos llegan con el concepto del paquete.</p>
          </div>
          <button
            type="button"
            onClick={() => setPkgForm({ name: "", credits: null, priceUsd: null, creditTypeKey: "package", isActive: true, sortOrder: (packages.at(-1)?.sortOrder ?? 0) + 1 })}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700"
          >
            <Plus className="h-3.5 w-3.5" /> Nuevo paquete
          </button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Paquete</th>
                <th className="py-2 pr-3 font-medium">Créditos</th>
                <th className="py-2 pr-3 font-medium">Precio</th>
                <th className="py-2 pr-3 font-medium">Por 1.000 créditos</th>
                <th className="py-2 pr-3 font-medium">Concepto</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {packages.map((p) => (
                <tr key={p.id} className={`border-b border-border last:border-0 ${p.isActive ? "" : "opacity-50"}`}>
                  <td className="py-3 pr-3 font-medium text-foreground">
                    {p.name}
                    {!p.isActive && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Inactivo</span>}
                  </td>
                  <td className="py-3 pr-3">{formatCredits(p.credits)}</td>
                  <td className="py-3 pr-3">{formatUsd(p.priceUsd)}</td>
                  <td className="py-3 pr-3 text-muted-foreground">{formatUsd(Math.round((p.priceUsd / p.credits) * 1000 * 100) / 100)}</td>
                  <td className="py-3 pr-3">{typeName(p.creditTypeKey)}</td>
                  <td className="py-3 text-right">
                    <button type="button" onClick={() => setPkgForm({ ...p })} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Editar ${p.name}`}>
                      <Pencil className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {typeForm && (
          <Modal
            title={typeForm.isNew ? "Nuevo concepto" : `Editar ${typeForm.name}`}
            onClose={() => setTypeForm(null)}
            onSubmit={saveType}
            busy={busy}
            valid={typeForm.name.trim().length >= 2 && (!typeForm.isNew || /^[a-z0-9_-]{2,40}$/.test(typeForm.key))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ct-name" className={labelClass}>Nombre</label>
                <input id="ct-name" value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} maxLength={60} className={fieldClass} />
              </div>
              <div>
                <label htmlFor="ct-key" className={labelClass}>Identificador</label>
                <input
                  id="ct-key"
                  value={typeForm.key}
                  disabled={!typeForm.isNew}
                  onChange={(e) => setTypeForm({ ...typeForm, key: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })}
                  maxLength={40}
                  placeholder="promocion"
                  className={`${fieldClass} disabled:opacity-60`}
                />
              </div>
            </div>
            <div>
              <label htmlFor="ct-desc" className={labelClass}>Descripción</label>
              <input id="ct-desc" value={typeForm.description} onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })} maxLength={200} className={fieldClass} />
            </div>
            <Toggle
              checked={typeForm.expiresWithPlan}
              disabled={typeForm.renewsMonthly}
              onChange={(v) => setTypeForm({ ...typeForm, expiresWithPlan: v })}
              label="Vencen al terminar la prueba o el plan"
              hint={typeForm.renewsMonthly ? "Los créditos del plan siempre terminan con el plan" : "Si está apagado, se mantienen aunque el plan termine"}
            />
            <div>
              <label htmlFor="ct-days" className={labelClass}>Vigencia en días (opcional)</label>
              <NumberField id="ct-days" decimals={0} min={1} max={3650} value={typeForm.validityDays} onChange={(v) => setTypeForm({ ...typeForm, validityDays: v })} placeholder="Sin vencimiento" className={fieldClass} />
              <p className="mt-1 text-xs text-muted-foreground">Cada entrega vence esa cantidad de días después de llegar. Vacío: no vencen por tiempo.</p>
            </div>
          </Modal>
        )}
        {pkgForm && (
          <Modal
            title={pkgForm.id ? `Editar ${pkgForm.name}` : "Nuevo paquete"}
            onClose={() => setPkgForm(null)}
            onSubmit={savePackage}
            busy={busy}
            valid={pkgForm.name.trim().length >= 2 && (pkgForm.credits ?? 0) >= 1 && (pkgForm.priceUsd ?? 0) > 0}
          >
            <div>
              <label htmlFor="pk-name" className={labelClass}>Nombre</label>
              <input id="pk-name" value={pkgForm.name} onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })} maxLength={60} placeholder="5.000 créditos" className={fieldClass} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pk-credits" className={labelClass}>Créditos</label>
                <NumberField id="pk-credits" decimals={0} min={1} value={pkgForm.credits} onChange={(v) => setPkgForm({ ...pkgForm, credits: v })} className={fieldClass} />
              </div>
              <div>
                <label htmlFor="pk-price" className={labelClass}>Precio (USD)</label>
                <NumberField id="pk-price" decimals={2} min={0} value={pkgForm.priceUsd} onChange={(v) => setPkgForm({ ...pkgForm, priceUsd: v })} className={fieldClass} />
              </div>
            </div>
            <div>
              <label htmlFor="pk-type" className={labelClass}>Concepto de los créditos</label>
              <select id="pk-type" value={pkgForm.creditTypeKey} onChange={(e) => setPkgForm({ ...pkgForm, creditTypeKey: e.target.value })} className={fieldClass}>
                {types.filter((t) => !t.renewsMonthly).map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pk-order" className={labelClass}>Orden</label>
              <NumberField id="pk-order" decimals={0} min={0} max={1000} value={pkgForm.sortOrder} onChange={(v) => setPkgForm({ ...pkgForm, sortOrder: v })} className={fieldClass} />
            </div>
            <Toggle checked={pkgForm.isActive} onChange={(v) => setPkgForm({ ...pkgForm, isActive: v })} label="Activo" hint="Las cuentas lo pueden comprar" />
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}
