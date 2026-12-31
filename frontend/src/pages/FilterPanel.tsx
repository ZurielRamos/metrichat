import { NumberTextField } from "@/components/ui/number-field";
import { useState, useEffect, useRef } from "react";
import { X, Plus, Trash2, Filter, ChevronDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { CustomField } from "@/services/api";

export interface FilterCondition {
  id: string;
  field: string;
  operator: string;
  value: string;
}

interface FilterPanelProps {
  open: boolean;
  onClose: () => void;
  filters: FilterCondition[];
  onChange: (filters: FilterCondition[]) => void;
  fields: CustomField[];
}

/** Tipos internos: los de los campos. */
type FieldType = string;

const ALL = ["text", "url", "email", "phone", "textarea", "select", "number", "date", "boolean", "array"];
const OPERATORS: { value: string; label: string; types: FieldType[] }[] = [
  { value: "equals", label: "es igual a", types: ["text", "url", "email", "phone", "textarea", "select", "number", "date", "boolean"] },
  { value: "not_equals", label: "no es igual a", types: ["text", "url", "email", "phone", "textarea", "select", "number", "date", "boolean"] },
  { value: "equals", label: "incluye la etiqueta", types: ["array"] },
  { value: "not_equals", label: "no incluye la etiqueta", types: ["array"] },
  { value: "contains", label: "contiene", types: ["text", "url", "email", "phone", "textarea", "array"] },
  { value: "starts_with", label: "empieza con", types: ["text", "url", "email", "phone", "textarea"] },
  { value: "greater_than", label: "mayor que", types: ["number", "date"] },
  { value: "less_than", label: "menor que", types: ["number", "date"] },
  { value: "is_empty", label: "está vacío", types: ALL },
  { value: "is_not_empty", label: "no está vacío", types: ALL },
];

const VALUELESS = new Set(["is_empty", "is_not_empty"]);

/** Un filtro sin valor todavía no se aplica (evita que «es igual a» vacío vacíe la lista mientras se escribe). */
export function isFilterComplete(f: FilterCondition): boolean {
  if (VALUELESS.has(f.operator)) return true;
  return f.value.trim() !== "";
}

export function FilterPanel({ open, onClose, filters, onChange, fields }: FilterPanelProps) {

  function addFilter() {
    const firstField = fields.find((f) => f.fieldKey === "status") || fields[0];
    onChange([...filters, { id: crypto.randomUUID(), field: firstField?.fieldKey || "status", operator: "equals", value: "" }]);
  }

  function updateFilter(id: string, updates: Partial<FilterCondition>) {
    onChange(filters.map((f) => f.id === id ? { ...f, ...updates } : f));
  }

  function removeFilter(id: string) {
    onChange(filters.filter((f) => f.id !== id));
  }

  function clearAll() {
    onChange([]);
  }

  function getFieldType(fieldKey: string): string {
    const field = fields.find((f) => f.fieldKey === fieldKey);
    return field?.fieldType || "text";
  }

  function getFieldOptions(fieldKey: string): string[] | null {
    const field = fields.find((f) => f.fieldKey === fieldKey);
    if (field?.fieldType === "boolean") return ["true", "false"];
    return field?.options || null;
  }

  function getOperatorsForField(fieldKey: string) {
    const type = getFieldType(fieldKey);
    const ops = OPERATORS.filter((op) => op.types.includes(type));
    return ops.length ? ops : OPERATORS.filter((op) => op.types.includes("text"));
  }

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.2 }}
        className="mb-4 shrink-0 rounded-3xl border border-border bg-card shadow-sm"
      >
        <div className="p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                <Filter className="h-4 w-4" />
              </span>
              <span className="text-base font-extrabold text-foreground">Filtros avanzados</span>
              {filters.length > 0 && (
                <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">{filters.length}</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {filters.length > 0 && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="rounded-full border border-red-200 px-3 py-1 text-xs font-bold text-red-600 transition-colors hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10"
                >
                  Limpiar todo
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                title="Cerrar filtros"
                className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter rows */}
          <div className="space-y-2.5">
            {filters.map((filter, idx) => (
              <FilterRow
                key={filter.id}
                filter={filter}
                fields={fields}
                operators={getOperatorsForField(filter.field)}
                fieldOptions={getFieldOptions(filter.field)}
                fieldType={getFieldType(filter.field)}
                onUpdate={(updates) => updateFilter(filter.id, updates)}
                onRemove={() => removeFilter(filter.id)}
                isFirst={idx === 0}
              />
            ))}
          </div>

          {/* Add filter button */}
          <button
            onClick={addFilter}
            type="button"
            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-dashed border-brand-300 px-4 py-2 text-xs font-bold text-brand-700 transition-colors hover:border-brand-500 hover:bg-brand-50 dark:border-brand-500/50 dark:text-brand-200 dark:hover:bg-brand-700/30"
          >
            <Plus className="h-3.5 w-3.5" />
            Agregar condición
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

function FilterRow({ filter, fields, operators, fieldOptions, fieldType, onUpdate, onRemove, isFirst }: {
  filter: FilterCondition;
  fields: CustomField[];
  operators: { value: string; label: string }[];
  fieldOptions: string[] | null;
  fieldType: string;
  onUpdate: (updates: Partial<FilterCondition>) => void;
  onRemove: () => void;
  isFirst: boolean;
}) {
  const [fieldOpen, setFieldOpen] = useState(false);
  const [operatorOpen, setOperatorOpen] = useState(false);
  const [valueOpen, setValueOpen] = useState(false);
  const fieldRef = useRef<HTMLDivElement>(null);
  const operatorRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (fieldRef.current && !fieldRef.current.contains(e.target as Node)) setFieldOpen(false);
      if (operatorRef.current && !operatorRef.current.contains(e.target as Node)) setOperatorOpen(false);
      if (valueRef.current && !valueRef.current.contains(e.target as Node)) setValueOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const needsValue = !["is_empty", "is_not_empty"].includes(filter.operator);
  const currentField = fields.find((f) => f.fieldKey === filter.field);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted/50 p-2">
      {/* AND label */}
      <span className="w-8 shrink-0 rounded-full bg-card py-1 text-center text-[11px] font-bold text-brand-700 shadow-sm dark:text-brand-200">
        {isFirst ? "Si" : "Y"}
      </span>

      {/* Field selector */}
      <div className="relative" ref={fieldRef}>
        <button
          onClick={() => setFieldOpen((v) => !v)}
          className={`flex items-center justify-between gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm text-left min-w-[120px] transition-all ${fieldOpen ? "border-brand-500 ring-2 ring-brand-500/20" : "border-border hover:border-brand-300"}`}
        >
          <span className="font-semibold text-foreground">{currentField?.fieldLabel || filter.field}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
        {fieldOpen && (
          <div className="absolute left-0 top-full mt-1 w-48 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-1.5 z-50 max-h-48 overflow-auto">
            {fields.map((f) => (
              <button
                key={f.fieldKey}
                onClick={() => {
                  onUpdate({ field: f.fieldKey, operator: "equals", value: "" });
                  setFieldOpen(false);
                }}
                className={`w-full px-3 py-2 text-sm text-left transition-colors rounded-xl ${filter.field === f.fieldKey ? "bg-brand-50 text-brand-700 dark:bg-brand-700 dark:text-brand-100 font-medium" : "text-foreground hover:bg-muted"}`}
              >
                {f.fieldLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Operator selector */}
      <div className="relative" ref={operatorRef}>
        <button
          onClick={() => setOperatorOpen((v) => !v)}
          className={`flex items-center justify-between gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm text-left min-w-[110px] transition-all ${operatorOpen ? "border-brand-500 ring-2 ring-brand-500/20" : "border-border hover:border-brand-300"}`}
        >
          <span className="text-muted-foreground">{operators.find((o) => o.value === filter.operator)?.label || OPERATORS.find((o) => o.value === filter.operator)?.label || filter.operator}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
        {operatorOpen && (
          <div className="absolute left-0 top-full mt-1 w-44 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-1.5 z-50">
            {operators.map((op) => (
              <button
                key={`${op.value}-${op.label}`}
                onClick={() => { onUpdate({ operator: op.value }); setOperatorOpen(false); }}
                className={`w-full px-3 py-2 text-sm text-left transition-colors rounded-xl ${filter.operator === op.value ? "bg-brand-50 text-brand-700 dark:bg-brand-700 dark:text-brand-100 font-medium" : "text-foreground hover:bg-muted"}`}
              >
                {op.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Value input */}
      {needsValue && (
        <>
          {fieldOptions && fieldOptions.length > 0 ? (
            <div className="relative" ref={valueRef}>
              <button
                onClick={() => setValueOpen((v) => !v)}
                className={`flex items-center justify-between gap-2 rounded-full border bg-card px-3.5 py-1.5 text-sm text-left min-w-[120px] transition-all ${valueOpen ? "border-brand-500 ring-2 ring-brand-500/20" : "border-border hover:border-brand-300"}`}
              >
                <span className={filter.value ? "text-foreground capitalize" : "text-muted-foreground"}>{optionLabel(filter.value, fieldType) || "Seleccionar..."}</span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
              {valueOpen && (
                <div className="absolute left-0 top-full mt-1 w-44 bg-popover text-popover-foreground rounded-2xl shadow-xl border border-border p-1.5 z-50 max-h-48 overflow-auto">
                  {fieldOptions.map((opt) => (
                    <button
                      key={opt}
                      onClick={() => { onUpdate({ value: opt }); setValueOpen(false); }}
                      className={`w-full px-3 py-2 text-sm text-left capitalize transition-colors rounded-xl ${filter.value === opt ? "bg-brand-50 text-brand-700 dark:bg-brand-700 dark:text-brand-100 font-medium" : "text-foreground hover:bg-muted"}`}
                    >
                      {optionLabel(opt, fieldType)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {fieldType === "number" ? (
                <NumberTextField
                  value={filter.value}
                  onChange={(v) => onUpdate({ value: v })}
                  placeholder="Valor..."
                  className="rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground min-w-[140px] focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                />
              ) : (
                <input
                  type={fieldType === "date" ? "date" : "text"}
                  value={filter.value}
                  onChange={(e) => onUpdate({ value: e.target.value })}
                  placeholder="Valor..."
                  className="rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground min-w-[140px] focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                />
              )}
            </>
          )}
        </>
      )}

      {/* Remove */}
      <button
        type="button"
        onClick={onRemove}
        title="Quitar condición"
        className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/10"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function optionLabel(value: string, fieldType: string): string {
  if (fieldType === "boolean") return value === "true" ? "Sí" : value === "false" ? "No" : value;
  return value;
}
