import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, CheckCircle2, Download, FileText, Loader2, Paperclip, Plus, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { NumberField } from "@/components/ui/number-field";
import { Pill, SearchInput, btnPrimary, btnSecondary, type Tone } from "@/components/ui/module-ui";
import {
  CURRENCIES,
  DOCUMENT_TYPE_LABELS,
  ENTRY_STATUS_LABELS,
  SOURCE_LABELS,
  apiError,
  finance,
  formatMoney,
  monthRange,
  todayBogota,
  type EntryFilters,
  type FinanceCategory,
  type FinanceEntry,
  type FinanceKind,
  type FinanceVendor,
} from "@/services/finance";
import { CategorySelect, FinanceModal, ReasonModal, fieldClass, labelClass } from "./shared";

const PAGE = 50;
const STATUS_TONE: Record<FinanceEntry["status"], Tone> = { pending: "warning", posted: "success", cancelled: "neutral" };

interface Props {
  categories: FinanceCategory[];
  vendors: FinanceVendor[];
  canWrite: boolean;
}

export function FinanceEntries({ categories, vendors, canWrite }: Props) {
  const [filters, setFilters] = useState<EntryFilters>(() => monthRange(0));
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<FinanceEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState<{ type: "reverse" | "cancel" | "post"; entry: FinanceEntry } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachTo, setAttachTo] = useState<FinanceEntry | null>(null);

  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const vendorName = useMemo(() => new Map(vendors.map((v) => [v.id, v.name])), [vendors]);
  const numberOf = useMemo(() => new Map(rows.map((r) => [r.id, r.entryNumber])), [rows]);

  const load = useCallback(
    (offset = 0) => {
      setLoading(true);
      finance
        .entries({ ...filters, q: search.trim() || undefined, limit: PAGE, offset })
        .then((r) => {
          setRows((prev) => (offset === 0 ? r.data : [...prev, ...r.data]));
          setTotal(r.total);
        })
        .catch((err) => toast.error(apiError(err, "No se pudieron cargar los movimientos")))
        .finally(() => setLoading(false));
    },
    [filters, search],
  );

  useEffect(() => {
    const t = setTimeout(() => load(0), 250);
    return () => clearTimeout(t);
  }, [load]);

  const setFilter = (key: keyof EntryFilters, value: string) => setFilters((f) => ({ ...f, [key]: value || undefined }));

  const runAction = async (reason: string, date: string) => {
    if (!action) return;
    try {
      if (action.type === "reverse") await finance.reverseEntry(action.entry.id, reason, date);
      else if (action.type === "cancel") await finance.cancelEntry(action.entry.id, reason);
      toast.success(action.type === "reverse" ? "Movimiento anulado" : "Movimiento cancelado");
      setAction(null);
      load(0);
    } catch (err) {
      toast.error(apiError(err, "No se pudo completar la acción"));
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !attachTo) return;
    try {
      await finance.attach(attachTo.id, file);
      toast.success("Comprobante adjuntado");
      load(0);
    } catch (err) {
      toast.error(apiError(err, "No se pudo adjuntar el comprobante"));
    } finally {
      setAttachTo(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className={labelClass} htmlFor="f-from">Desde</label>
          <input id="f-from" type="date" className={`${fieldClass} w-40`} value={filters.from ?? ""} onChange={(e) => setFilter("from", e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="f-to">Hasta</label>
          <input id="f-to" type="date" className={`${fieldClass} w-40`} value={filters.to ?? ""} onChange={(e) => setFilter("to", e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="f-kind">Tipo</label>
          <select id="f-kind" className={`${fieldClass} w-36`} value={filters.kind ?? ""} onChange={(e) => setFilter("kind", e.target.value)}>
            <option value="">Todos</option>
            <option value="income">Ingresos</option>
            <option value="expense">Egresos</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="f-status">Estado</label>
          <select id="f-status" className={`${fieldClass} w-36`} value={filters.status ?? ""} onChange={(e) => setFilter("status", e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(ENTRY_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div className="w-56">
          <label className={labelClass} htmlFor="f-cat">Categoría</label>
          <CategorySelect id="f-cat" includeAll categories={categories} kind={filters.kind as FinanceKind | undefined} value={filters.categoryId ?? ""} onChange={(v) => setFilter("categoryId", v)} />
        </div>
        <div className="w-48">
          <label className={labelClass} htmlFor="f-vendor">Proveedor</label>
          <select id="f-vendor" className={fieldClass} value={filters.vendorId ?? ""} onChange={(e) => setFilter("vendorId", e.target.value)}>
            <option value="">Todos</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
        <div className="min-w-48 flex-1">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar número, descripción o documento" />
        </div>
        <button type="button" className={btnSecondary} onClick={() => finance.exportCsv(filters).catch((err) => toast.error(apiError(err, "No se pudo exportar")))}>
          <Download className="h-4 w-4" /> Exportar CSV
        </button>
        {canWrite && (
          <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Nuevo movimiento
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="px-4 py-2.5 font-medium">Número</th>
              <th className="px-4 py-2.5 font-medium">Fecha</th>
              <th className="px-4 py-2.5 font-medium">Categoría / proveedor</th>
              <th className="px-4 py-2.5 font-medium">Descripción</th>
              <th className="px-4 py-2.5 font-medium">Estado</th>
              <th className="px-4 py-2.5 text-right font-medium">Monto</th>
              <th className="px-4 py-2.5 text-right font-medium">COP</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const isReversal = !!e.reversesEntryId;
              const sign = (e.kind === "income") !== isReversal ? "" : "−";
              return (
                <tr key={e.id} className={`border-b border-border last:border-0 ${e.status === "cancelled" || e.reversedByEntryId ? "opacity-60" : ""}`}>
                  <td className="px-4 py-2.5">
                    <p className="font-mono text-xs text-foreground">{e.entryNumber}</p>
                    <p className="text-[11px] text-muted-foreground">{SOURCE_LABELS[e.source]}</p>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <p className="text-foreground">{e.accrualDate}</p>
                    {e.paidDate && e.paidDate !== e.accrualDate && <p className="text-[11px] text-muted-foreground">Pagado {e.paidDate}</p>}
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="text-foreground">{catName.get(e.categoryId) ?? "—"}</p>
                    {e.vendorId && <p className="text-xs text-muted-foreground">{vendorName.get(e.vendorId)}</p>}
                  </td>
                  <td className="max-w-xs px-4 py-2.5">
                    <p className="truncate text-foreground">{e.description ?? "—"}</p>
                    {e.documentNumber && (
                      <p className="text-xs text-muted-foreground">
                        {DOCUMENT_TYPE_LABELS[e.documentType ?? "other"]} {e.documentNumber}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <Pill tone={STATUS_TONE[e.status]}>{ENTRY_STATUS_LABELS[e.status]}</Pill>
                    {isReversal && <p className="mt-1 text-[11px] text-muted-foreground">Anula {numberOf.get(e.reversesEntryId!) ?? "otro movimiento"}</p>}
                    {e.reversedByEntryId && <p className="mt-1 text-[11px] text-red-600">Anulado</p>}
                  </td>
                  <td className={`px-4 py-2.5 text-right whitespace-nowrap ${e.kind === "income" && !isReversal ? "text-green-700 dark:text-green-400" : "text-foreground"}`}>
                    {sign}
                    {formatMoney(e.amountMinor, e.currency)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                    {e.currency === "COP" ? "" : `${sign}${formatMoney(e.amountBaseMinor)}`}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1">
                      {e.documentName && (
                        <IconAction label="Descargar comprobante" onClick={() => finance.document(e).catch((err) => toast.error(apiError(err, "No se pudo descargar")))}>
                          <FileText className="h-4 w-4" />
                        </IconAction>
                      )}
                      {canWrite && (
                        <>
                          <IconAction label="Adjuntar comprobante" onClick={() => { setAttachTo(e); fileInput.current?.click(); }}>
                            <Paperclip className="h-4 w-4" />
                          </IconAction>
                          {e.status === "pending" && (
                            <>
                              <IconAction label="Confirmar pago" onClick={() => setAction({ type: "post", entry: e })}>
                                <CheckCircle2 className="h-4 w-4 text-green-600" />
                              </IconAction>
                              <IconAction label="Cancelar" onClick={() => setAction({ type: "cancel", entry: e })}>
                                <XCircle className="h-4 w-4" />
                              </IconAction>
                            </>
                          )}
                          {e.status === "posted" && !isReversal && !e.reversedByEntryId && (
                            <IconAction label="Anular" onClick={() => setAction({ type: "reverse", entry: e })}>
                              <RotateCcw className="h-4 w-4 text-red-600" />
                            </IconAction>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && !loading && <p className="px-4 py-10 text-center text-sm text-muted-foreground">No hay movimientos con estos filtros.</p>}
        {loading && rows.length === 0 && (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      {rows.length < total && (
        <button type="button" className={btnSecondary} disabled={loading} onClick={() => load(rows.length)}>
          {loading ? "Cargando..." : `Ver más (${total - rows.length})`}
        </button>
      )}

      <input ref={fileInput} type="file" className="hidden" accept=".pdf,.xml,.png,.jpg,.jpeg,.webp" onChange={(e) => onFile(e.target.files?.[0])} />

      <EntryForm open={creating} categories={categories} vendors={vendors} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(0); }} />

      <PostModal entry={action?.type === "post" ? action.entry : null} onClose={() => setAction(null)} onDone={() => { setAction(null); load(0); }} />

      <ReasonModal
        open={action?.type === "reverse"}
        title={`Anular ${action?.entry.entryNumber ?? ""}`}
        description="Se registra un movimiento de reverso por el mismo monto. El original no se borra y queda marcado como anulado."
        confirmLabel="Anular movimiento"
        danger
        withDate={todayBogota()}
        dateLabel="Fecha de la anulación"
        onClose={() => setAction(null)}
        onConfirm={runAction}
      />
      <ReasonModal
        open={action?.type === "cancel"}
        title={`Cancelar ${action?.entry.entryNumber ?? ""}`}
        description="El movimiento pendiente no se pagará ni se cobrará. No afecta los reportes."
        confirmLabel="Cancelar movimiento"
        onClose={() => setAction(null)}
        onConfirm={runAction}
      />
    </div>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
      {children}
    </button>
  );
}

function PostModal({ entry, onClose, onDone }: { entry: FinanceEntry | null; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState(todayBogota());
  const [busy, setBusy] = useState(false);
  useEffect(() => setDate(todayBogota()), [entry]);
  const submit = async () => {
    if (!entry) return;
    setBusy(true);
    try {
      await finance.postEntry(entry.id, date);
      toast.success("Movimiento confirmado");
      onDone();
    } catch (err) {
      toast.error(apiError(err, "No se pudo confirmar"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FinanceModal
      open={!!entry}
      title={`Confirmar ${entry?.entryNumber ?? ""}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>Cancelar</button>
          <button type="button" className={btnPrimary} disabled={busy || !date} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar
          </button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">
        {entry?.kind === "income" ? "Registra la fecha en que se recibió el dinero." : "Registra la fecha en que se pagó."}
      </p>
      <div>
        <label className={labelClass} htmlFor="post-date">Fecha de pago</label>
        <input id="post-date" type="date" className={fieldClass} value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
    </FinanceModal>
  );
}

interface EntryFormState {
  kind: FinanceKind;
  categoryId: string;
  vendorId: string;
  status: "posted" | "pending";
  accrualDate: string;
  paidDate: string;
  currency: string;
  amount: number | null;
  taxAmount: number | null;
  withholdingAmount: number | null;
  manualRate: boolean;
  fxRate: number | null;
  documentType: string;
  documentNumber: string;
  description: string;
}

const emptyEntry = (): EntryFormState => ({
  kind: "expense",
  categoryId: "",
  vendorId: "",
  status: "posted",
  accrualDate: todayBogota(),
  paidDate: todayBogota(),
  currency: "COP",
  amount: null,
  taxAmount: null,
  withholdingAmount: null,
  manualRate: false,
  fxRate: null,
  documentType: "",
  documentNumber: "",
  description: "",
});

function EntryForm({ open, categories, vendors, onClose, onSaved }: { open: boolean; categories: FinanceCategory[]; vendors: FinanceVendor[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<EntryFormState>(emptyEntry);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(emptyEntry());
  }, [open]);
  const set = <K extends keyof EntryFormState>(k: K, v: EntryFormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const decimals = f.currency === "COP" || f.currency === "CLP" ? 0 : 2;

  const submit = async () => {
    setBusy(true);
    try {
      await finance.createEntry({
        kind: f.kind,
        categoryId: f.categoryId,
        vendorId: f.vendorId || null,
        status: f.status,
        accrualDate: f.accrualDate,
        paidDate: f.status === "posted" ? f.paidDate || f.accrualDate : undefined,
        currency: f.currency,
        amount: f.amount,
        taxAmount: f.taxAmount,
        withholdingAmount: f.withholdingAmount,
        fxRate: f.currency !== "COP" && f.manualRate ? f.fxRate : undefined,
        documentType: f.documentType || undefined,
        documentNumber: f.documentNumber || undefined,
        description: f.description || undefined,
      });
      toast.success("Movimiento registrado");
      onSaved();
    } catch (err) {
      toast.error(apiError(err, "No se pudo registrar el movimiento"));
    } finally {
      setBusy(false);
    }
  };

  const valid = !!f.categoryId && !!f.amount && f.amount > 0 && !!f.accrualDate && (!f.manualRate || f.currency === "COP" || (f.fxRate ?? 0) > 0);

  return (
    <FinanceModal
      open={open}
      wide
      title="Nuevo movimiento"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>Cancelar</button>
          <button type="button" className={btnPrimary} disabled={busy || !valid} onClick={submit}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Registrar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        {(["income", "expense"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setF((s) => ({ ...s, kind: k, categoryId: "" }))}
            className={`rounded-xl border px-4 py-3 text-sm font-semibold ${f.kind === k ? (k === "income" ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300" : "border-red-500 bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300") : "border-border text-muted-foreground"}`}
          >
            {k === "income" ? "Ingreso" : "Egreso"}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="e-cat">Categoría</label>
          <CategorySelect id="e-cat" categories={categories} kind={f.kind} value={f.categoryId} onChange={(v) => set("categoryId", v)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="e-vendor">{f.kind === "income" ? "Cliente / pagador" : "Proveedor"}</label>
          <select id="e-vendor" className={fieldClass} value={f.vendorId} onChange={(e) => set("vendorId", e.target.value)}>
            <option value="">Sin asignar</option>
            {vendors.filter((v) => v.isActive).map((v) => (
              <option key={v.id} value={v.id}>{v.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-currency">Moneda</label>
          <select id="e-currency" className={fieldClass} value={f.currency} onChange={(e) => set("currency", e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-amount">Monto total</label>
          <NumberField id="e-amount" min={0} decimals={decimals} value={f.amount} onChange={(v) => set("amount", v)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="e-tax">Impuesto incluido (IVA)</label>
          <NumberField id="e-tax" min={0} decimals={decimals} value={f.taxAmount} onChange={(v) => set("taxAmount", v)} placeholder="Opcional" />
        </div>
        <div>
          <label className={labelClass} htmlFor="e-wh">Retención</label>
          <NumberField id="e-wh" min={0} decimals={decimals} value={f.withholdingAmount} onChange={(v) => set("withholdingAmount", v)} placeholder="Opcional" />
        </div>
      </div>

      {f.currency !== "COP" && (
        <div className="rounded-xl border border-border bg-muted/40 p-3">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={f.manualRate} onChange={(e) => set("manualRate", e.target.checked)} />
            Ingresar la tasa de cambio manualmente
          </label>
          {f.manualRate ? (
            <div className="mt-3">
              <label className={labelClass} htmlFor="e-rate">1 {f.currency} = ? COP</label>
              <NumberField id="e-rate" min={0} decimals={4} value={f.fxRate} onChange={(v) => set("fxRate", v)} />
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">Se usa la tasa del día del movimiento (TRM para USD). Otras monedas requieren tasa manual.</p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className={labelClass} htmlFor="e-status">Estado</label>
          <select id="e-status" className={fieldClass} value={f.status} onChange={(e) => set("status", e.target.value as "posted" | "pending")}>
            <option value="posted">{f.kind === "income" ? "Cobrado" : "Pagado"}</option>
            <option value="pending">{f.kind === "income" ? "Por cobrar" : "Por pagar"}</option>
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-date">Fecha del movimiento</label>
          <input id="e-date" type="date" className={fieldClass} value={f.accrualDate} onChange={(e) => set("accrualDate", e.target.value)} />
        </div>
        {f.status === "posted" && (
          <div>
            <label className={labelClass} htmlFor="e-paid">Fecha de pago</label>
            <input id="e-paid" type="date" className={fieldClass} value={f.paidDate} onChange={(e) => set("paidDate", e.target.value)} />
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="e-doctype">Documento</label>
          <select id="e-doctype" className={fieldClass} value={f.documentType} onChange={(e) => set("documentType", e.target.value)}>
            <option value="">Sin documento</option>
            {Object.entries(DOCUMENT_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="e-docnum">Número de documento</label>
          <input id="e-docnum" className={fieldClass} value={f.documentNumber} maxLength={60} onChange={(e) => set("documentNumber", e.target.value)} placeholder="Ej. FE-1234" />
        </div>
      </div>
      <div>
        <label className={labelClass} htmlFor="e-desc">Descripción</label>
        <textarea id="e-desc" rows={2} className={fieldClass} value={f.description} maxLength={1000} onChange={(e) => set("description", e.target.value)} />
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Ban className="h-3.5 w-3.5" /> Un movimiento registrado no se edita: si hay un error, se anula y se registra de nuevo.
      </p>
    </FinanceModal>
  );
}
