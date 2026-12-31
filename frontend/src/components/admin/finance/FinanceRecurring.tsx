import { useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Play, Plus, Repeat } from "lucide-react";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ConfirmModal";
import { NumberField } from "@/components/ui/number-field";
import { Pill, SectionCard, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import {
  CURRENCIES,
  FREQUENCY_LABELS,
  apiError,
  finance,
  formatMoney,
  toMajor,
  todayBogota,
  type FinanceCategory,
  type FinanceKind,
  type FinanceVendor,
  type RecurringRule,
} from "@/services/finance";
import { CategorySelect, FinanceModal, fieldClass, labelClass } from "./shared";

interface Props {
  categories: FinanceCategory[];
  vendors: FinanceVendor[];
  canWrite: boolean;
}

export function FinanceRecurring({ categories, vendors, canWrite }: Props) {
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [editing, setEditing] = useState<RecurringRule | "new" | null>(null);
  const [confirmRun, setConfirmRun] = useState(false);
  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const vendorName = useMemo(() => new Map(vendors.map((v) => [v.id, v.name])), [vendors]);

  const load = () => finance.recurring().then(setRules).catch((err) => toast.error(apiError(err, "No se pudieron cargar los recurrentes")));
  useEffect(() => {
    load();
  }, []);

  const runNow = async () => {
    try {
      const r = await finance.runRecurring();
      toast.success(r.generated ? `Se generaron ${r.generated} movimiento(s)` : "No había movimientos por generar");
      setConfirmRun(false);
      load();
    } catch (err) {
      toast.error(apiError(err, "No se pudo ejecutar"));
    }
  };

  return (
    <SectionCard
      icon={Repeat}
      title="Gastos e ingresos recurrentes"
      description="Se generan solos cada día a las 6:30 a. m. (hora Colombia). Quedan pendientes de pago salvo que se marquen como automáticos."
      action={
        canWrite && (
          <div className="flex gap-2">
            <button type="button" className={btnSecondary} onClick={() => setConfirmRun(true)}>
              <Play className="h-4 w-4" /> Generar ahora
            </button>
            <button type="button" className={btnPrimary} onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" /> Nuevo
            </button>
          </div>
        )
      }
    >
      {rules.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay reglas recurrentes. Crea una para el hosting, herramientas o nómina.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 font-medium">Nombre</th>
              <th className="py-2 font-medium">Categoría</th>
              <th className="py-2 font-medium">Frecuencia</th>
              <th className="py-2 font-medium">Próxima</th>
              <th className="py-2 text-right font-medium">Monto</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className={`border-b border-border last:border-0 ${r.isActive ? "" : "opacity-50"}`}>
                <td className="py-2.5">
                  <p className="text-foreground">{r.name}</p>
                  {r.vendorId && <p className="text-xs text-muted-foreground">{vendorName.get(r.vendorId)}</p>}
                </td>
                <td className="py-2.5 text-muted-foreground">{catName.get(r.categoryId)}</td>
                <td className="py-2.5">
                  {FREQUENCY_LABELS[r.frequency]} {r.autoPost && <Pill tone="info">Automático</Pill>}
                </td>
                <td className="py-2.5">{r.isActive ? r.nextRunDate : <Pill>Inactiva</Pill>}</td>
                <td className={`py-2.5 text-right ${r.kind === "income" ? "text-green-700 dark:text-green-400" : "text-foreground"}`}>{formatMoney(r.amountMinor, r.currency)}</td>
                <td className="py-2.5 text-right">
                  {canWrite && (
                    <button type="button" onClick={() => setEditing(r)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted" aria-label={`Editar ${r.name}`}>
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <RuleForm rule={editing} categories={categories} vendors={vendors} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      <ConfirmModal
        open={confirmRun}
        onClose={() => setConfirmRun(false)}
        onConfirm={runNow}
        title="Generar recurrentes"
        description="Se crearán los movimientos de todas las reglas activas cuya fecha ya llegó. Las que ya se generaron no se repiten."
        confirmLabel="Generar"
      />
    </SectionCard>
  );
}

interface RuleState {
  name: string;
  kind: FinanceKind;
  categoryId: string;
  vendorId: string;
  currency: string;
  amount: number | null;
  frequency: RecurringRule["frequency"];
  startDate: string;
  endDate: string;
  autoPost: boolean;
  isActive: boolean;
}

function RuleForm({ rule, categories, vendors, onClose, onSaved }: { rule: RecurringRule | "new" | null; categories: FinanceCategory[]; vendors: FinanceVendor[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<RuleState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!rule) return setF(null);
    if (rule === "new") {
      setF({ name: "", kind: "expense", categoryId: "", vendorId: "", currency: "COP", amount: null, frequency: "monthly", startDate: todayBogota(), endDate: "", autoPost: false, isActive: true });
    } else {
      setF({
        name: rule.name,
        kind: rule.kind,
        categoryId: rule.categoryId,
        vendorId: rule.vendorId ?? "",
        currency: rule.currency,
        amount: toMajor(rule.amountMinor, rule.currency),
        frequency: rule.frequency,
        startDate: rule.nextRunDate,
        endDate: rule.endDate ?? "",
        autoPost: rule.autoPost,
        isActive: rule.isActive,
      });
    }
  }, [rule]);
  if (!f) return null;
  const set = <K extends keyof RuleState>(k: K, v: RuleState[K]) => setF((s) => (s ? { ...s, [k]: v } : s));

  const submit = async () => {
    setBusy(true);
    try {
      const body = { ...f, vendorId: f.vendorId || null, endDate: f.endDate || null };
      if (rule === "new") await finance.createRecurring(body);
      else if (rule) await finance.updateRecurring(rule.id, body);
      toast.success("Regla guardada");
      onSaved();
    } catch (err) {
      toast.error(apiError(err, "No se pudo guardar la regla"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FinanceModal
      open
      title={rule === "new" ? "Nueva regla recurrente" : "Editar regla recurrente"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>Cancelar</button>
          <button type="button" className={btnPrimary} disabled={busy || !f.name.trim() || !f.categoryId || !f.amount} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
          </button>
        </>
      }
    >
      <div>
        <label className={labelClass} htmlFor="r-name">Nombre</label>
        <input id="r-name" className={fieldClass} value={f.name} maxLength={160} onChange={(e) => set("name", e.target.value)} placeholder="Ej. Servidor de producción" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="r-kind">Tipo</label>
          <select id="r-kind" className={fieldClass} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as FinanceKind, categoryId: "" })}>
            <option value="expense">Egreso</option>
            <option value="income">Ingreso</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="r-cat">Categoría</label>
          <CategorySelect id="r-cat" categories={categories} kind={f.kind} value={f.categoryId} onChange={(v) => set("categoryId", v)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="r-vendor">Proveedor</label>
          <select id="r-vendor" className={fieldClass} value={f.vendorId} onChange={(e) => set("vendorId", e.target.value)}>
            <option value="">Sin asignar</option>
            {vendors.filter((v) => v.isActive || v.id === f.vendorId).map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="r-freq">Frecuencia</label>
          <select id="r-freq" className={fieldClass} value={f.frequency} onChange={(e) => set("frequency", e.target.value as RecurringRule["frequency"])}>
            {Object.entries(FREQUENCY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="r-cur">Moneda</label>
          <select id="r-cur" className={fieldClass} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="r-amount">Monto</label>
          <NumberField id="r-amount" min={0} decimals={f.currency === "COP" ? 0 : 2} value={f.amount} onChange={(v) => set("amount", v)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="r-start">{rule === "new" ? "Primera fecha" : "Próxima fecha"}</label>
          <input id="r-start" type="date" className={fieldClass} value={f.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="r-end">Termina (opcional)</label>
          <input id="r-end" type="date" className={fieldClass} value={f.endDate} onChange={(e) => set("endDate", e.target.value)} />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm text-foreground">
        <input type="checkbox" className="mt-0.5" checked={f.autoPost} onChange={(e) => set("autoPost", e.target.checked)} />
        <span>
          Registrar como pagado automáticamente
          <span className="block text-xs text-muted-foreground">Úsalo para débitos automáticos de tarjeta. Si no, el movimiento queda pendiente hasta confirmarlo.</span>
        </span>
      </label>
      {rule !== "new" && (
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Regla activa
        </label>
      )}
      {f.currency !== "COP" && <p className="text-xs text-muted-foreground">En moneda extranjera se usa la tasa del día de cada movimiento.</p>}
    </FinanceModal>
  );
}
