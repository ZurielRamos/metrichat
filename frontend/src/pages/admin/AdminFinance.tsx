import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BarChart3, BrainCircuit, CreditCard, FileSpreadsheet, FolderTree, List, Lock, Repeat, Table2 } from "lucide-react";
import { toast } from "sonner";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { canPlatform } from "@/lib/platform";
import { apiError, finance, type FinanceCategory, type FinanceVendor } from "@/services/finance";
import { FinanceSummary } from "@/components/admin/finance/FinanceSummary";
import { FinanceEntries } from "@/components/admin/finance/FinanceEntries";
import { FinanceRecurring } from "@/components/admin/finance/FinanceRecurring";
import { FinanceCatalogs } from "@/components/admin/finance/FinanceCatalogs";
import { FinancePeriods } from "@/components/admin/finance/FinancePeriods";
import { FinanceGateways } from "@/components/admin/finance/FinanceGateways";
import { FinanceUnitEconomics } from "@/components/admin/finance/FinanceUnitEconomics";
import { FinancePnl } from "@/components/admin/finance/FinancePnl";
import { FinanceAccountingExport } from "@/components/admin/finance/FinanceAccountingExport";

const SECTIONS = [
  { id: "resumen", label: "Resumen", icon: BarChart3 },
  { id: "resultados", label: "Estado de resultados", icon: Table2 },
  { id: "margen", label: "Margen y costos de IA", icon: BrainCircuit },
  { id: "movimientos", label: "Movimientos", icon: List },
  { id: "recurrentes", label: "Recurrentes", icon: Repeat },
  { id: "catalogos", label: "Categorías y proveedores", icon: FolderTree },
  { id: "pasarelas", label: "Pasarelas y conciliación", icon: CreditCard },
  { id: "periodos", label: "Períodos", icon: Lock },
  { id: "exportacion", label: "Exportación contable", icon: FileSpreadsheet },
] as const;

type Section = (typeof SECTIONS)[number]["id"];
const isSection = (v: string | null): v is Section => SECTIONS.some((s) => s.id === v);

/** Contabilidad de la plataforma: entradas y salidas de dinero de la empresa. */
export function AdminFinance() {
  const { user } = useAuth();
  const canWrite = canPlatform(user, "finance.write");
  const canClose = canPlatform(user, "finance.close");
  // La sección va en la URL (?seccion=movimientos) para enlazarla y no perderla al recargar.
  const [params, setParams] = useSearchParams();
  const current = params.get("seccion");
  const section: Section = isSection(current) ? current : "resumen";
  const setSection = (id: Section) => setParams(id === "resumen" ? {} : { seccion: id }, { replace: true });
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [vendors, setVendors] = useState<FinanceVendor[]>([]);

  const loadCatalogs = useCallback(() => {
    Promise.all([finance.categories(), finance.vendors()])
      .then(([c, v]) => {
        setCategories(c);
        setVendors(v);
      })
      .catch((err) => toast.error(apiError(err, "No se pudieron cargar las categorías")));
  }, []);

  useEffect(() => {
    loadCatalogs();
  }, [loadCatalogs]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-1 pt-4 pb-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Contabilidad</h1>
        <p className="mt-1 text-sm text-muted-foreground">Ingresos y egresos de la empresa, en COP.</p>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1, ease: "easeOut" }} className="min-h-0 flex-1 overflow-auto py-4">
        <div className="flex flex-col gap-6 lg:flex-row">
          <nav className="flex shrink-0 gap-1 overflow-x-auto lg:w-64 lg:flex-col lg:self-start lg:rounded-3xl lg:border lg:border-border lg:bg-card lg:p-2 lg:shadow-sm" aria-label="Secciones de contabilidad">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={section === id ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors lg:w-full ${section === id ? "bg-brand-600 text-white shadow-md shadow-brand-600/20" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                <Icon className="h-4 w-4 shrink-0" /> {label}
              </button>
            ))}
          </nav>

          <div className="min-w-0 flex-1">
            {section === "resumen" && <FinanceSummary />}
            {section === "resultados" && <FinancePnl />}
            {section === "margen" && <FinanceUnitEconomics />}
            {section === "movimientos" && <FinanceEntries categories={categories} vendors={vendors} canWrite={canWrite} />}
            {section === "recurrentes" && <FinanceRecurring categories={categories} vendors={vendors} canWrite={canWrite} />}
            {section === "catalogos" && <FinanceCatalogs categories={categories} vendors={vendors} canWrite={canWrite} onChanged={loadCatalogs} />}
            {section === "pasarelas" && <FinanceGateways canWrite={canWrite} />}
            {section === "periodos" && <FinancePeriods canClose={canClose} />}
            {section === "exportacion" && <FinanceAccountingExport canConfigure={canClose} />}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
