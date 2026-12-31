import { NumberField } from "@/components/ui/number-field";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Zap, ChevronDown } from "lucide-react";
import type { TransformConfig, TransformType } from "@/types";

const TRANSFORMS: { value: TransformType; label: string; description: string }[] = [
  { value: "none", label: "Sin transformación", description: "Asignar el valor tal cual" },
  { value: "concat", label: "Concatenar", description: "Unir múltiples campos con un separador" },
  { value: "uppercase", label: "Mayúsculas", description: "Convertir todo el texto a MAYÚSCULAS" },
  { value: "lowercase", label: "Minúsculas", description: "Convertir todo el texto a minúsculas" },
  { value: "trim", label: "Recortar espacios", description: "Eliminar espacios al inicio y final" },
  { value: "extract", label: "Extraer", description: "Obtener una parte del texto (primeros/últimos N caracteres)" },
  { value: "replace", label: "Reemplazar", description: "Sustituir un texto por otro" },
  { value: "date_format", label: "Formatear fecha", description: "Cambiar el formato de una fecha" },
  { value: "math", label: "Operación numérica", description: "Aplicar una operación matemática (+, -, ×, ÷)" },
  { value: "fixed", label: "Valor fijo", description: "Ignorar la fuente y asignar un valor constante" },
  { value: "template", label: "Plantilla", description: "Construir texto con variables {{columna}}" },
];

interface TransformModalProps {
  open: boolean;
  onClose: () => void;
  fieldLabel: string;
  sourceFields: string[];
  value: TransformConfig;
  onChange: (config: TransformConfig) => void;
}

export function TransformModal({ open, onClose, fieldLabel, sourceFields, value, onChange }: TransformModalProps) {
  const [config, setConfig] = useState<TransformConfig>(value);
  const [typeOpen, setTypeOpen] = useState(false);

  const selectedTransform = TRANSFORMS.find((t) => t.value === config.type);

  const handleSave = () => {
    onChange(config);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.15, ease: "easeIn" } }}
            transition={{ duration: 0.25 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl shadow-2xl border border-border bg-popover overflow-visible"
          >
            <div className="p-5 overflow-visible">
              {/* Header */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                    <Zap className="h-4 w-4 text-purple-600" />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-foreground tracking-tight">Transformar: {fieldLabel}</h3>
                    <p className="text-sm text-muted-foreground">Aplica una operación antes de guardar el valor</p>
                  </div>
                </div>
                <button onClick={onClose} className="p-1 rounded-full hover:bg-muted text-muted-foreground"><X className="h-4 w-4" /></button>
              </div>

              {/* Transform type selector + config in grid */}
              <div className="space-y-3">
                {/* Type selector */}
                <div className="relative">
                  <label className="block text-[11px] text-muted-foreground mb-1">Operación</label>
                  <button
                    type="button"
                    onClick={() => setTypeOpen((v) => !v)}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-left flex items-center justify-between"
                  >
                    <span className="text-foreground">{selectedTransform?.label || "Seleccionar"}</span>
                    <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${typeOpen ? 'rotate-180' : ''}`} />
                  </button>
                  <AnimatePresence>
                    {typeOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="absolute left-0 right-0 top-full mt-1 bg-popover text-popover-foreground rounded-2xl border border-border shadow-xl p-1.5 z-50 max-h-52 overflow-auto"
                      >
                        {TRANSFORMS.map((t) => (
                          <button
                            key={t.value}
                            type="button"
                            onClick={() => { setConfig({ type: t.value }); setTypeOpen(false); }}
                            className={`w-full px-3 py-2 text-left transition-colors rounded-xl ${config.type === t.value ? 'bg-brand-50' : 'hover:bg-muted'}`}
                          >
                            <span className={`text-xs ${config.type === t.value ? 'font-medium text-brand-700' : 'text-foreground'}`}>{t.label}</span>
                            <p className="text-[10px] text-muted-foreground">{t.description}</p>
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Config based on type */}
                {config.type === "concat" && (
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1">Separador entre campos</label>
                    <input type="text" value={config.separator || ""} onChange={(e) => setConfig({ ...config, separator: e.target.value })} placeholder='" " (espacio)' className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    <p className="text-[10px] text-muted-foreground mt-1">Los {sourceFields.length} campo(s) mapeados se unirán con este separador</p>
                  </div>
                )}

                {config.type === "extract" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Desde posición</label>
                      <NumberField decimals={0} value={config.start ?? null} onChange={(v) => setConfig({ ...config, start: v ?? undefined })} placeholder="0" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Hasta posición</label>
                      <NumberField decimals={0} value={config.end ?? null} onChange={(v) => setConfig({ ...config, end: v ?? undefined })} placeholder="Final" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                  </div>
                )}

                {config.type === "replace" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Buscar</label>
                      <input type="text" value={config.from || ""} onChange={(e) => setConfig({ ...config, from: e.target.value })} placeholder="Texto a buscar" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Reemplazar por</label>
                      <input type="text" value={config.to || ""} onChange={(e) => setConfig({ ...config, to: e.target.value })} placeholder="Nuevo texto" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                  </div>
                )}

                {config.type === "date_format" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Formato origen</label>
                      <input type="text" value={config.fromFormat || ""} onChange={(e) => setConfig({ ...config, fromFormat: e.target.value })} placeholder="DD/MM/YYYY" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm font-mono focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Formato destino</label>
                      <input type="text" value={config.toFormat || ""} onChange={(e) => setConfig({ ...config, toFormat: e.target.value })} placeholder="YYYY-MM-DD" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm font-mono focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                  </div>
                )}

                {config.type === "math" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Operador</label>
                      <div className="flex gap-1">
                        {["+", "-", "*", "/"].map((op) => (
                          <button key={op} type="button" onClick={() => setConfig({ ...config, operator: op })} className={`flex-1 py-2 rounded-lg border text-sm font-mono transition-colors ${config.operator === op ? 'bg-brand-50 border-brand-300 text-brand-700' : 'border-border text-muted-foreground hover:bg-muted'}`}>{op}</button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-muted-foreground mb-1">Valor</label>
                      <NumberField decimals={4} value={config.operand ?? null} onChange={(v) => setConfig({ ...config, operand: v ?? undefined })} placeholder="0" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    </div>
                  </div>
                )}

                {config.type === "fixed" && (
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1">Valor fijo a asignar</label>
                    <input type="text" value={config.fixedValue || ""} onChange={(e) => setConfig({ ...config, fixedValue: e.target.value })} placeholder="Valor constante" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                  </div>
                )}

                {config.type === "template" && (
                  <div>
                    <label className="block text-[11px] text-muted-foreground mb-1">Plantilla</label>
                    <input type="text" value={config.template || ""} onChange={(e) => setConfig({ ...config, template: e.target.value })} placeholder="{{Nombre}} {{Apellido}}" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm font-mono focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                    <div className="flex flex-wrap gap-1 mt-2">
                      {sourceFields.map((f) => (
                        <button key={f} type="button" onClick={() => setConfig({ ...config, template: (config.template || "") + `{{${f}}}` })} className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground hover:bg-brand-50 hover:text-brand-700 transition-colors">{`{{${f}}}`}</button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-border">
                <button onClick={onClose} className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground rounded-full hover:bg-muted transition-colors">Cancelar</button>
                <button onClick={handleSave} className="px-5 py-2 text-sm rounded-full transition-colors bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-lg shadow-accent-500/30">Aplicar</button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
