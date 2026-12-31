import { DropdownSelect } from "@/components/ui/dropdown-select";
import { useEffect, useState } from "react";
import { Building, FolderTree, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Pill, SectionCard, btnGhost, btnPrimary, btnSecondary } from "@/components/ui/module-ui";
import { NumberTextField } from "@/components/ui/number-field";
import { VENDOR_KIND_LABELS, apiError, finance, type FinanceCategory, type FinanceVendor } from "@/services/finance";
import { FinanceModal, fieldClass, labelClass } from "./shared";

interface Props {
  categories: FinanceCategory[];
  vendors: FinanceVendor[];
  canWrite: boolean;
  onChanged: () => void;
}

export function FinanceCatalogs({ categories, vendors, canWrite, onChanged }: Props) {
  const [catForm, setCatForm] = useState<{ id?: string; parentId: string; kind: "income" | "expense"; name: string; isActive: boolean; accountCode: string } | null>(null);
  const [vendorForm, setVendorForm] = useState<(Partial<FinanceVendor> & { name: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const groups = categories.filter((c) => !c.parentId);

  const saveCategory = async () => {
    if (!catForm) return;
    setBusy(true);
    try {
      if (catForm.id) {
        await finance.updateCategory(catForm.id, { name: catForm.name, isActive: catForm.isActive, accountCode: catForm.accountCode || null });
      } else {
        const created = await finance.createCategory({ name: catForm.name, kind: catForm.kind, parentId: catForm.parentId });
        if (catForm.accountCode) await finance.updateCategory(created.id, { accountCode: catForm.accountCode });
      }
      toast.success("Categoría guardada");
      setCatForm(null);
      onChanged();
    } catch (err) {
      toast.error(apiError(err, "No se pudo guardar la categoría"));
    } finally {
      setBusy(false);
    }
  };

  const saveVendor = async () => {
    if (!vendorForm) return;
    setBusy(true);
    try {
      const { id, ...body } = vendorForm;
      if (id) await finance.updateVendor(id, body);
      else await finance.createVendor(body);
      toast.success("Proveedor guardado");
      setVendorForm(null);
      onChanged();
    } catch (err) {
      toast.error(apiError(err, "No se pudo guardar el proveedor"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <SectionCard icon={FolderTree} title="Categorías" description="Las del sistema se usan en los registros automáticos y no se pueden desactivar.">
        <div className="space-y-5">
          {groups.map((g) => (
            <div key={g.id}>
              <div className="mb-1.5 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{g.name}</p>
                {canWrite && (
                  <button type="button" className={btnGhost} onClick={() => setCatForm({ parentId: g.id, kind: g.kind, name: "", isActive: true, accountCode: "" })}>
                    <Plus className="h-3.5 w-3.5" /> Subcategoría
                  </button>
                )}
              </div>
              <ul className="divide-y divide-border rounded-2xl border border-border">
                {categories
                  .filter((c) => c.parentId === g.id)
                  .map((c) => (
                    <li key={c.id} className={`flex items-center justify-between px-3 py-2 ${c.isActive ? "" : "opacity-50"}`}>
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-foreground">
                        {c.name} {c.isSystem && <Pill>Sistema</Pill>} {!c.isActive && <Pill>Inactiva</Pill>}
                        {c.accountCode ? (
                          <span className="font-mono text-xs text-muted-foreground" title="Cuenta contable">{c.accountCode}</span>
                        ) : (
                          <Pill tone="warning" className="whitespace-nowrap">Sin cuenta contable</Pill>
                        )}
                      </span>
                      {canWrite && (
                        <button type="button" aria-label={`Editar ${c.name}`} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" onClick={() => setCatForm({ id: c.id, parentId: c.parentId ?? "", kind: c.kind, name: c.name, isActive: c.isActive, accountCode: c.accountCode ?? "" })}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon={Building}
        title="Proveedores y clientes"
        description="Con su documento tributario para que el contador pueda conciliar."
        action={
          canWrite && (
            <button type="button" className={btnPrimary} onClick={() => setVendorForm({ name: "", kind: "supplier" })}>
              <Plus className="h-4 w-4" /> Nuevo
            </button>
          )
        }
      >
        {vendors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay proveedores registrados.</p>
        ) : (
          <ul className="divide-y divide-border">
            {vendors.map((v) => (
              <li key={v.id} className={`flex items-center justify-between gap-3 py-2.5 ${v.isActive ? "" : "opacity-50"}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm text-foreground">{v.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {VENDOR_KIND_LABELS[v.kind]}
                    {v.country ? ` · ${v.country}` : ""}
                    {v.taxId ? ` · ${v.taxIdType ?? ""} ${v.taxId}` : ""}
                  </p>
                </div>
                {canWrite && (
                  <button type="button" aria-label={`Editar ${v.name}`} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted" onClick={() => setVendorForm({ ...v })}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <FinanceModal
        open={!!catForm}
        title={catForm?.id ? "Editar categoría" : "Nueva subcategoría"}
        onClose={() => setCatForm(null)}
        footer={
          <>
            <button type="button" className={btnSecondary} onClick={() => setCatForm(null)}>Cancelar</button>
            <button type="button" className={btnPrimary} disabled={busy || !catForm?.name.trim()} onClick={saveCategory}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </button>
          </>
        }
      >
        {catForm && (
          <>
            <div>
              <label className={labelClass} htmlFor="c-name">Nombre</label>
              <input id="c-name" className={fieldClass} value={catForm.name} maxLength={120} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
            </div>
            <div>
              <label className={labelClass} htmlFor="c-account">Cuenta contable (PUC)</label>
              <NumberTextField id="c-account" decimals={0} min={0} value={catForm.accountCode} onChange={(v) => setCatForm({ ...catForm, accountCode: v })} placeholder="La define el contador, p. ej. 513595" />
              <p className="mt-1 text-xs text-muted-foreground">Se usa al exportar a Siigo o Alegra. Entre 4 y 12 dígitos.</p>
            </div>
            {catForm.id && !categories.find((c) => c.id === catForm.id)?.isSystem && (
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={catForm.isActive} onChange={(e) => setCatForm({ ...catForm, isActive: e.target.checked })} /> Activa
              </label>
            )}
          </>
        )}
      </FinanceModal>

      <FinanceModal
        open={!!vendorForm}
        title={vendorForm?.id ? "Editar proveedor" : "Nuevo proveedor o cliente"}
        onClose={() => setVendorForm(null)}
        footer={
          <>
            <button type="button" className={btnSecondary} onClick={() => setVendorForm(null)}>Cancelar</button>
            <button type="button" className={btnPrimary} disabled={busy || !vendorForm?.name.trim()} onClick={saveVendor}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </button>
          </>
        }
      >
        {vendorForm && <VendorFields value={vendorForm} onChange={setVendorForm} />}
      </FinanceModal>
    </div>
  );
}

function VendorFields({ value, onChange }: { value: Partial<FinanceVendor> & { name: string }; onChange: (v: Partial<FinanceVendor> & { name: string }) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value.id]);
  const set = (patch: Partial<FinanceVendor>) => {
    const next = { ...v, ...patch };
    setV(next);
    onChange(next);
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className={labelClass} htmlFor="v-name">Nombre o razón social</label>
        <input id="v-name" className={fieldClass} value={v.name} maxLength={160} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div>
        <label className={labelClass} htmlFor="v-kind">Tipo</label>
        <DropdownSelect id="v-kind" tall className="w-full" value={v.kind ?? "supplier"} onChange={(val) => set({ kind: val as FinanceVendor["kind"] })} options={[...Object.entries(VENDOR_KIND_LABELS).map(([value, label]) => ({ value, label }))]} />
      </div>
      <div>
        <label className={labelClass} htmlFor="v-country">País (código)</label>
        <input id="v-country" className={fieldClass} value={v.country ?? ""} maxLength={2} placeholder="CO, US..." onChange={(e) => set({ country: e.target.value.toUpperCase() })} />
      </div>
      <div>
        <label className={labelClass} htmlFor="v-taxtype">Tipo de documento</label>
        <DropdownSelect id="v-taxtype" tall className="w-full" value={v.taxIdType ?? ""} onChange={(val) => set({ taxIdType: val || null })} options={[{ value: "", label: "Sin documento" }, { value: "NIT", label: "NIT" }, { value: "CC", label: "Cédula de ciudadanía" }, { value: "CE", label: "Cédula de extranjería" }, { value: "TAX_ID", label: "Identificación tributaria extranjera" }]} />
      </div>
      <div>
        <label className={labelClass} htmlFor="v-taxid">Número de documento</label>
        <input id="v-taxid" className={fieldClass} value={v.taxId ?? ""} maxLength={40} onChange={(e) => set({ taxId: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelClass} htmlFor="v-email">Correo</label>
        <input id="v-email" type="email" className={fieldClass} value={v.email ?? ""} maxLength={160} onChange={(e) => set({ email: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelClass} htmlFor="v-notes">Notas</label>
        <textarea id="v-notes" rows={2} className={fieldClass} value={v.notes ?? ""} maxLength={2000} onChange={(e) => set({ notes: e.target.value })} />
      </div>
      {v.id && (
        <label className="flex items-center gap-2 text-sm text-foreground sm:col-span-2">
          <input type="checkbox" checked={v.isActive ?? true} onChange={(e) => set({ isActive: e.target.checked })} /> Activo
        </label>
      )}
    </div>
  );
}
