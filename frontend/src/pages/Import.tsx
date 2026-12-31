import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { FileUploader } from "@/components/FileUploader";
import { DataPreview } from "@/components/DataPreview";
import { FieldMapper } from "@/components/FieldMapper";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import {
  getTargetFields,
  uploadFile,
  uploadFileAsync,
  getActiveImportJob,
  getTemplateByStructure,
  getCustomFields,
  validatePreview,
  deduplicatePreview,
  executeImport,
  getImportJob,
  getImportHistory,
  cancelImportJob,
  type ImportEntity,
} from "@/services/api";
import { companiesImportApi } from "@/services/companies";
import { TEMPLATE_CSV, suggestMapping } from "./empresas/importSupport";
import type {
  TargetField,
  ParseResult,
  MappingConfig,
  ImportJob,
  ValidationPreviewResult,
  DeduplicatePreviewResult,
  DeduplicateStrategy,
  ValidationRule,
} from "@/types";
import {
  CheckCircle,
  Check,
  Upload,
  GitCompareArrows,
  AlertCircle,
  Eye,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Copy,
  Loader2,
  XCircle,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CONTACT_COUNTRY_CODES, DEFAULT_CONTACT_COUNTRY_CODE } from "@/lib/phoneCountries";

const DEFAULT_IMPORT_STATUS = "lead";

/** Campos por los que se puede detectar una empresa que ya existe (los mismos que valida el servidor). */
const COMPANY_MATCH_FIELDS = ["documentNumber", "name", "email", "phone1"];
// Se usan solo si la cuenta no tiene estados configurados en el campo de sistema "status"
const FALLBACK_STATUSES = [
  "lead", "contactado", "interesado", "oportunidad",
  "cliente", "premium", "fidelizado", "inactivo", "perdido",
];

type Step = "upload" | "preview" | "map" | "validate" | "deduplicate" | "processing" | "success";

/**
 * Asistente de importación de archivos (CSV o Excel): subir, revisar, mapear,
 * validar, detectar duplicados y cargar. Sirve a contactos y a empresas; lo que
 * cambia entre ambos es el destino de los datos, los campos y los textos.
 */
export function Import({ entity = "contacts" }: { entity?: ImportEntity }) {
  const isCompanies = entity === "companies";
  const noun = isCompanies ? "empresas" : "contactos";
  const [step, setStep] = useState<Step>("upload");
  const [targetFields, setTargetFields] = useState<TargetField[]>([]);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [mapping, setMapping] = useState<MappingConfig>({});
  const [matchFields, setMatchFields] = useState<string[]>([]);
  const [deduplicateStrategy, setDeduplicateStrategy] = useState<DeduplicateStrategy>("merge_non_empty");
  const [overwriteFields, setOverwriteFields] = useState<string[]>([]);
  const [initialTransforms, setInitialTransforms] = useState<Record<string, any>>({});
  const [currentTransforms, setCurrentTransforms] = useState<Record<string, any>>({});
  const [validationResult, setValidationResult] = useState<ValidationPreviewResult | null>(null);
  const [deduplicateResult, setDeduplicateResult] = useState<DeduplicatePreviewResult | null>(null);
  const [importJob, setImportJob] = useState<ImportJob | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preloadedFields, setPreloadedFields] = useState(0);
  const [defaultStatus, setDefaultStatus] = useState<string>(DEFAULT_IMPORT_STATUS);
  const [defaultCountryCode, setDefaultCountryCode] = useState<string>(DEFAULT_CONTACT_COUNTRY_CODE);
  const [statusOptions, setStatusOptions] = useState<string[]>(FALLBACK_STATUSES);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { slug } = useParams();
  const backPath = `/${slug}/${isCompanies ? "empresas" : "clients"}`;
  const navigate = useNavigate();
  const { user } = useAuth();
  const currentTenant = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = currentTenant?.tenantId;

  useEffect(() => {
    async function loadFields() {
      try {
        if (isCompanies) {
          if (tenantId) setTargetFields(await companiesImportApi.targetFields(tenantId));
          return;
        }
        const systemFields = await getTargetFields();
        if (tenantId) {
          const customFields = await getCustomFields(tenantId);
          const configuredStatuses = customFields.find((f) => f.fieldKey === "status")?.options;
          if (configuredStatuses && configuredStatuses.length > 0) {
            setStatusOptions(configuredStatuses);
            setDefaultStatus((prev) =>
              configuredStatuses.includes(prev) ? prev : configuredStatuses[0],
            );
          }
          const customTargetFields: TargetField[] = customFields
            .filter((f) => !f.isSystem && f.fieldType !== "computed")
            .map((f) => ({
              field: f.fieldKey,
              label: f.fieldLabel,
              required: f.isRequired,
              type: (f.fieldType === "select" ? "list" : f.fieldType) as any,
              allowMultiple: false,
              category: "Campos personalizados",
            }));
          setTargetFields([...systemFields, ...customTargetFields]);
        } else {
          setTargetFields(systemFields);
        }
      } catch {
        setError("No se pudo conectar con el servidor");
      }
    }
    loadFields();
  }, [tenantId, isCompanies]);

  // Check for active import jobs on mount
  const [activeJob, setActiveJob] = useState<ImportJob | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    getActiveImportJob(tenantId, entity).then((job) => {
      if (!job) return;

      if (job.status === 'awaiting_mapping') {
        // Job parsed, ready for mapping — restore state
        setActiveJob(job);
        setImportJob(job);
        if (job.parsedHeaders && job.parsedPreview) {
          setParseResult({
            headers: job.parsedHeaders,
            preview: job.parsedPreview,
            totalRows: job.totalRows,
            fileId: job.fileId || '',
          });
          setStep("preview");
        }
      } else if (job.status === 'parsing') {
        // Still parsing — show progress and poll
        setActiveJob(job);
        setImportJob(job);
        setStep("processing");
        pollRef.current = setInterval(async () => {
          try {
            const updated = await getImportJob(job.id);
            setActiveJob(updated);
            setImportJob(updated);
            if (updated.status === 'awaiting_mapping') {
              if (pollRef.current) clearInterval(pollRef.current);
              if (updated.parsedHeaders && updated.parsedPreview) {
                setParseResult({
                  headers: updated.parsedHeaders,
                  preview: updated.parsedPreview,
                  totalRows: updated.totalRows,
                  fileId: updated.fileId || '',
                });
                setStep("preview");
              }
            } else if (['failed', 'cancelled'].includes(updated.status)) {
              if (pollRef.current) clearInterval(pollRef.current);
              setError(updated.errorMessage || 'Error al procesar el archivo');
              setStep("upload");
            }
          } catch {}
        }, 2000);
      } else if (['pending', 'transforming', 'validating', 'deduplicating', 'loading'].includes(job.status)) {
        // Import in progress
        setActiveJob(job);
        setImportJob(job);
        setStep("processing");
        pollRef.current = setInterval(async () => {
          try {
            const updated = await getImportJob(job.id);
            setActiveJob(updated);
            setImportJob(updated);
            if (['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(updated.status)) {
              if (pollRef.current) clearInterval(pollRef.current);
              if (updated.status === 'completed' || updated.status === 'completed_with_errors') {
                setStep("success");
              }
            }
          } catch {}
        }, 2000);
      }
    }).catch(() => {});
  }, [tenantId, entity]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const handleFileSelected = async (file: File) => {
    setIsLoading(true);
    setError(null);
    // Cancel any previous active job
    if (activeJob && !['completed', 'failed', 'cancelled'].includes(activeJob.status)) {
      try { await cancelImportJob(activeJob.id); } catch {}
    }
    setActiveJob(null);
    setImportJob(null);
    try {
      // For files > 5MB, use async parse (queued in background)
      if (file.size > 5 * 1024 * 1024 && tenantId) {
        const job = await uploadFileAsync(file, tenantId, entity);
        setActiveJob(job);
        setImportJob(job);
        setStep("processing");
        // Poll for completion
        pollRef.current = setInterval(async () => {
          try {
            const updated = await getImportJob(job.id);
            setActiveJob(updated);
            setImportJob(updated);
            if (updated.status === 'awaiting_mapping') {
              if (pollRef.current) clearInterval(pollRef.current);
              if (updated.parsedHeaders && updated.parsedPreview) {
                setParseResult({
                  headers: updated.parsedHeaders,
                  preview: updated.parsedPreview,
                  totalRows: updated.totalRows,
                  fileId: updated.fileId || '',
                });
                setStep("preview");
              }
            } else if (['failed', 'cancelled'].includes(updated.status)) {
              if (pollRef.current) clearInterval(pollRef.current);
              setError(updated.errorMessage || 'Error al procesar el archivo');
              setStep("upload");
            }
          } catch {}
        }, 2000);
      } else {
        // Small files: parse synchronously (fast)
        const result = await uploadFile(file);
        setParseResult(result);
        setStep("preview");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al procesar el archivo";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoToMapping = async () => {
    const initialMapping: MappingConfig = {};
    targetFields.forEach((f) => { initialMapping[f.field] = []; });

    if (parseResult && tenantId) {
      try {
        const template = await getTemplateByStructure(tenantId, parseResult.headers, entity);
        if (!template && isCompanies) {
          // Primera vez con estas columnas: se propone un mapeo por el nombre de cada una.
          const suggested = suggestMapping(parseResult.headers, targetFields);
          let loaded = 0;
          for (const [field, sources] of Object.entries(suggested)) {
            if (!initialMapping.hasOwnProperty(field)) continue;
            initialMapping[field] = sources;
            loaded++;
          }
          setPreloadedFields(loaded);
        }
        if (template) {
          const headers = new Set(parseResult.headers);
          let loaded = 0;
          for (const [field, sources] of Object.entries(template.mapping)) {
            if (!initialMapping.hasOwnProperty(field)) continue;
            const validSources = sources.filter((s) => headers.has(s));
            if (validSources.length > 0) {
              initialMapping[field] = validSources;
              loaded++;
            }
          }
          setPreloadedFields(loaded);
          if (template.transforms) setInitialTransforms(template.transforms);
        }
      } catch { /* silently fail */ }
    }

    setMapping(initialMapping);
    setStep("map");
  };

  const handleSubmitMapping = async (transforms?: Record<string, any>) => {
    if (!parseResult || !tenantId) return;
    setCurrentTransforms(transforms || {});
    setIsLoading(true);
    setError(null);
    try {
      const result = isCompanies
        ? await companiesImportApi.validatePreview(tenantId, { fileId: parseResult.fileId, mapping, transforms })
        : await validatePreview({ fileId: parseResult.fileId, tenantId, mapping, transforms, defaultCountryCode: defaultCountryCode || undefined });
      setValidationResult(result);
      setStep("validate");
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || "Error en la validación";
      if (message.includes("expirado") || message.includes("no encontrado")) {
        setError("El archivo expiró. Sube el archivo nuevamente.");
      } else {
        setError(message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoToDeduplicate = async () => {
    if (!parseResult || !tenantId) return;
    if (matchFields.length === 0) {
      // Skip dedup, go directly to import
      await handleExecuteImport();
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const result = isCompanies
        ? await companiesImportApi.deduplicatePreview(tenantId, { fileId: parseResult.fileId, mapping, transforms: currentTransforms, matchFields })
        : await deduplicatePreview({ fileId: parseResult.fileId, tenantId, mapping, transforms: currentTransforms, matchFields, defaultCountryCode: defaultCountryCode || undefined });
      setDeduplicateResult(result);
      setStep("deduplicate");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error en la deduplicación";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!parseResult || !tenantId) return;
    setIsLoading(true);
    setError(null);
    setStep("processing");
    try {
      const params = {
        fileId: parseResult.fileId,
        mapping,
        transforms: currentTransforms,
        matchFields: matchFields.length > 0 ? matchFields : undefined,
        deduplicateStrategy: matchFields.length > 0 ? deduplicateStrategy : undefined,
        overwriteFields: deduplicateStrategy === 'overwrite_selected' ? overwriteFields : undefined,
        headers: parseResult.headers,
        templateName: "auto",
      };
      const job = isCompanies
        ? await companiesImportApi.execute(tenantId, params)
        : await executeImport({ tenantId, ...params, defaultStatus, defaultCountryCode: defaultCountryCode || undefined });
      setImportJob(job);

      // If async (still pending/processing), poll for status
      if (!['completed', 'completed_with_errors', 'failed'].includes(job.status)) {
        pollRef.current = setInterval(async () => {
          try {
            const updated = await getImportJob(job.id);
            setImportJob(updated);
            if (['completed', 'completed_with_errors', 'failed', 'cancelled'].includes(updated.status)) {
              if (pollRef.current) clearInterval(pollRef.current);
              pollRef.current = null;
              setStep("success");
            }
          } catch { /* ignore polling errors */ }
        }, 1500);
      } else {
        setStep("success");
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al ejecutar la importación";
      setError(message);
      setStep("validate");
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = async () => {
    if (pollRef.current) clearInterval(pollRef.current);
    // Cancel active job in backend if one exists
    if (activeJob && !['completed', 'failed', 'cancelled'].includes(activeJob.status)) {
      try { await cancelImportJob(activeJob.id); } catch {}
    }
    setStep("upload");
    setParseResult(null);
    setMapping({});
    setImportJob(null);
    setActiveJob(null);
    setValidationResult(null);
    setDeduplicateResult(null);
    setError(null);
    setPreloadedFields(0);
    setMatchFields([]);
    setCurrentTransforms({});
  };

  const steps = [
    { key: "upload", label: "Subir archivo", icon: Upload },
    { key: "preview", label: "Revisar datos", icon: Eye },
    { key: "map", label: "Mapear campos", icon: GitCompareArrows },
    { key: "validate", label: "Validar", icon: ShieldCheck },
    { key: "deduplicate", label: "Duplicados", icon: Copy },
    { key: "success", label: "Completado", icon: CheckCircle },
  ] as const;

  const stepKeys = steps.map((s) => s.key);
  const currentStepIdx = stepKeys.indexOf(step === "processing" ? "success" : step as any);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Encabezado y pasos */}
      <div className="shrink-0 px-1 pt-4 pb-5">
        <button
          type="button"
          onClick={() => navigate(backPath)}
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> {isCompanies ? "Volver a empresas" : "Volver a contactos"}
        </button>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-foreground">{isCompanies ? "Importar empresas" : "Importar contactos"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sube un archivo, revisa los datos, asigna los campos, valida, revisa duplicados y carga.</p>
        <ol className="mt-5 flex flex-wrap items-center gap-2" aria-label="Pasos de la importación">
          {steps.map((s, idx) => {
            const Icon = s.icon;
            const isActive = s.key === step || (step === "processing" && s.key === "success");
            const isPast = currentStepIdx > idx;
            return (
              <li key={s.key} className="flex items-center gap-2" aria-current={isActive ? "step" : undefined}>
                <span
                  className={cn(
                    "flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-sm font-semibold transition-all",
                    isActive
                      ? "bg-brand-600 text-white shadow-md shadow-brand-600/25"
                      : isPast
                        ? "bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300"
                        : "border border-border bg-card text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                      isActive ? "bg-white/20" : isPast ? "bg-accent-400 text-brand-900" : "bg-muted",
                    )}
                  >
                    {isPast ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                  </span>
                  {s.label}
                </span>
                {idx < steps.length - 1 && <span className={cn("h-0.5 w-6 rounded-full", isPast ? "bg-accent-400" : "bg-border")} />}
              </li>
            );
          })}
        </ol>
      </div>
      {/* Light section - content */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.1 }} className="flex-1 min-h-0 flex flex-col pb-4 overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
          {/* Error */}
          {error && (
            <div className="mx-5 mt-5 mb-4 flex shrink-0 items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              {step !== "upload" && (
                <button onClick={handleReset} className="text-xs font-medium text-red-800 hover:text-red-900 underline shrink-0">
                  Comenzar de nuevo
                </button>
              )}
            </div>
          )}

          {/* Step: Upload */}
          {step === "upload" && (
            <div className="flex-1 flex items-center justify-center">
              <div className="w-full max-w-xl">
                <FileUploader onFileSelected={handleFileSelected} isLoading={isLoading} />
                {isCompanies && (
                  <p className="mt-3 text-center text-xs text-muted-foreground">
                    ¿No sabes cómo armar el archivo?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: "text/csv;charset=utf-8" }));
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "plantilla-empresas.csv";
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="font-medium text-brand-700 hover:underline dark:text-brand-300"
                    >
                      Descarga la plantilla
                    </button>
                    . La columna "Matriz" permite crear sucursales de una cadena.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Step: Preview */}
          {step === "preview" && parseResult && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto">
                <DataPreview headers={parseResult.headers} preview={parseResult.preview} totalRows={parseResult.totalRows} />
              </div>
              <div className="flex justify-between px-4 py-3 shrink-0 border-t border-border">
                <Button onClick={handleReset} variant="outline" size="lg" className="gap-2 rounded-full px-6 font-semibold">
                  <Upload className="h-4 w-4" /> Subir otro archivo
                </Button>
                <Button onClick={handleGoToMapping} size="lg" className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                  Continuar al mapeo <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Step: Map */}
          {step === "map" && parseResult && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {preloadedFields > 0 && (
                <div className="mx-5 mt-5 mb-3 shrink-0 rounded-2xl border border-accent-200 bg-accent-50 p-3.5 text-sm text-accent-700 dark:border-accent-500/30 dark:bg-accent-500/10 dark:text-accent-300">
                  Se precargaron <strong>{preloadedFields}</strong> campos del mapeo anterior.
                </div>
              )}
              {!isCompanies && (
              <div className="shrink-0 mx-4 mt-4 mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">Estado de los contactos nuevos</p>
                  <p className="text-xs text-muted-foreground">
                    Se asigna a los contactos creados que no tengan estado en el archivo.
                    Si mapeas una columna al campo Estado, esa tiene prioridad.
                  </p>
                </div>
                <DropdownSelect
                  className="w-52"
                  value={defaultStatus}
                  onChange={setDefaultStatus}
                  options={statusOptions.map((s) => ({ value: s, label: s }))}
                />
              </div>
              )}
              {!isCompanies && (
              <div className="shrink-0 mx-4 mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">Indicativo de los teléfonos</p>
                  <p className="text-xs text-muted-foreground">
                    Se usa en los teléfonos del archivo que no traen indicativo. Si el número ya empieza con + o
                    mapeas una columna al campo Código de país, esos tienen prioridad. Las filas con teléfono sin
                    indicativo se rechazan.
                  </p>
                </div>
                <DropdownSelect
                  className="w-64"
                  value={defaultCountryCode}
                  onChange={setDefaultCountryCode}
                  options={[
                    { value: "", label: "Ninguno (exigirlo en cada fila)" },
                    ...CONTACT_COUNTRY_CODES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
                  ]}
                />
              </div>
              )}
              <div className="flex-1 min-h-0">
                <FieldMapper
                  targetFields={targetFields}
                  sourceHeaders={parseResult.headers}
                  preview={parseResult.preview}
                  mapping={mapping}
                  onMappingChange={setMapping}
                  onSubmit={handleSubmitMapping}
                  isLoading={isLoading}
                  initialTransforms={initialTransforms}
                />
              </div>
            </div>
          )}

          {/* Step: Validate */}
          {step === "validate" && validationResult && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto p-6">
                {/* Summary cards */}
                <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-3xl border border-border bg-card p-5 text-center shadow-sm">
                    <p className="text-3xl font-extrabold tracking-tight text-foreground">{validationResult.totalRows.toLocaleString("es-CO")}</p>
                    <p className="text-xs text-muted-foreground mt-1">Filas totales</p>
                  </div>
                  <div className="rounded-3xl border border-green-200 bg-green-50 p-5 text-center dark:border-green-500/25 dark:bg-green-500/10">
                    <p className="text-3xl font-extrabold tracking-tight text-green-600 dark:text-green-400">{validationResult.valid}</p>
                    <p className="text-xs text-green-700 dark:text-green-300 mt-1">Válidas (muestra de {validationResult.sampleSize || 100})</p>
                  </div>
                  <div className="rounded-3xl border border-red-200 bg-red-50 p-5 text-center dark:border-red-500/25 dark:bg-red-500/10">
                    <p className="text-3xl font-extrabold tracking-tight text-red-600 dark:text-red-400">{validationResult.invalid}</p>
                    <p className="text-xs text-red-700 dark:text-red-300 mt-1">Con errores</p>
                  </div>
                  <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-center dark:border-amber-500/25 dark:bg-amber-500/10">
                    <p className="text-3xl font-extrabold tracking-tight text-amber-600 dark:text-amber-400">{Array.isArray(validationResult.warnings) ? (validationResult.warnings as unknown[]).length : validationResult.warnings}</p>
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">Advertencias</p>
                  </div>
                </div>

                {validationResult.invalid === 0 && validationResult.warnings === 0 && (
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-green-50 border border-green-200 mb-6">
                    <CheckCircle className="h-5 w-5 text-green-500" />
                    <p className="text-sm text-green-700 font-medium">Todos los registros pasaron la validación correctamente.</p>
                  </div>
                )}

                {/* Error table */}
                {validationResult.errors.length > 0 && (
                  <div className="mb-4">
                    <h3 className="text-base font-extrabold text-foreground mb-2 flex items-center gap-2 tracking-tight">
                      <XCircle className="h-4 w-4 text-red-500" /> Errores ({validationResult.errors.length})
                    </h3>
                    <div className="overflow-hidden rounded-2xl border border-red-100 dark:border-red-500/25">
                      <table className="w-full text-xs">
                        <thead className="bg-red-50">
                          <tr>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Fila</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Campo</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Error</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Valor</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Sugerencia</th>
                          </tr>
                        </thead>
                        <tbody>
                          {validationResult.errors.slice(0, 20).map((err, idx) => (
                            <tr key={idx} className="border-t border-red-50">
                              <td className="px-3 py-2 font-mono text-muted-foreground">#{err.rowNumber}</td>
                              <td className="px-3 py-2 font-medium text-foreground">{err.field}</td>
                              <td className="px-3 py-2 text-red-600">{err.message}</td>
                              <td className="px-3 py-2 text-muted-foreground font-mono">{err.originalValue || "—"}</td>
                              <td className="px-3 py-2 text-green-600 font-mono">{err.suggestedValue || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {validationResult.errors.length > 20 && (
                        <div className="px-3 py-2 bg-red-50 text-xs text-red-500 text-center">
                          ...y {validationResult.errors.length - 20} errores más
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Warnings table */}
                {validationResult.warnings.length > 0 && (
                  <div>
                    <h3 className="text-base font-extrabold text-foreground mb-2 flex items-center gap-2 tracking-tight">
                      <AlertTriangle className="h-4 w-4 text-amber-500" /> Advertencias ({validationResult.warnings.length})
                    </h3>
                    <div className="overflow-hidden rounded-2xl border border-amber-100 dark:border-amber-500/25">
                      <table className="w-full text-xs">
                        <thead className="bg-amber-50">
                          <tr>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Fila</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Campo</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Advertencia</th>
                            <th className="px-3 py-2 text-left text-muted-foreground font-medium">Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {validationResult.warnings.slice(0, 10).map((w, idx) => (
                            <tr key={idx} className="border-t border-amber-50">
                              <td className="px-3 py-2 font-mono text-muted-foreground">#{w.rowNumber}</td>
                              <td className="px-3 py-2 font-medium text-foreground">{w.field}</td>
                              <td className="px-3 py-2 text-amber-600">{w.message}</td>
                              <td className="px-3 py-2 text-muted-foreground font-mono">{w.originalValue || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Dedup field selector - always show */}
                <div className="mt-6 p-4 rounded-2xl bg-blue-50 border border-blue-200">
                  <p className="text-sm font-medium text-blue-800 mb-1">Detección de duplicados</p>
                  <p className="text-xs text-blue-600 mb-3">{`Selecciona un campo para detectar ${noun} que ya existen en la base de datos.`}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setMatchFields([])}
                      className={cn(
                        "px-4 py-2 rounded-full border text-sm font-medium transition-colors",
                        matchFields.length === 0 ? "border-blue-400 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300" : "border-blue-100 dark:border-blue-500/25 bg-muted text-muted-foreground hover:bg-card"
                      )}
                    >
                      No verificar
                    </button>
                    {targetFields.filter((f) => Object.keys(mapping).includes(f.field) && (mapping[f.field]?.length > 0) && (!isCompanies || COMPANY_MATCH_FIELDS.includes(f.field))).map((f) => (
                      <button
                        key={f.field}
                        type="button"
                        onClick={() => setMatchFields([f.field])}
                        className={cn(
                          "px-4 py-2 rounded-full border text-sm font-medium transition-colors",
                          matchFields[0] === f.field ? "border-blue-400 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300" : "border-blue-100 dark:border-blue-500/25 bg-muted text-muted-foreground hover:bg-card"
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Strategy selector */}
                {matchFields.length > 0 && (
                  <div className="mt-4 rounded-3xl border border-brand-200 bg-brand-50 p-5 dark:border-brand-500/30 dark:bg-brand-700/20">
                    <p className="text-sm font-medium text-brand-800 mb-2">Estrategia para duplicados</p>
                    <p className="text-xs text-brand-600 mb-3">{`Si se detectan ${noun} duplicad${isCompanies ? "as" : "os"}, ¿qué hacer?`}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { value: 'merge_non_empty', label: 'Completar vacíos', desc: 'Solo llenar campos que estén vacíos' },
                        { value: 'overwrite', label: 'Sobrescribir todo', desc: 'Reemplazar todos los campos con datos nuevos' },
                        { value: 'overwrite_selected', label: 'Sobrescribir campos', desc: 'Elegir qué campos actualizar' },
                        { value: 'keep_existing', label: 'Mantener existente', desc: 'No modificar duplicados' },
                        { value: 'append_tags', label: 'Fusionar tags', desc: 'Combinar etiquetas y completar vacíos' },
                      ] as const).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDeduplicateStrategy(opt.value)}
                          className={cn(
                            "text-left p-3.5 rounded-2xl border transition-colors",
                            deduplicateStrategy === opt.value ? "border-brand-400 bg-card" : "border-brand-100 hover:bg-card"
                          )}
                        >
                          <p className={cn("text-xs font-medium", deduplicateStrategy === opt.value ? "text-brand-700" : "text-foreground")}>{opt.label}</p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">{opt.desc}</p>
                        </button>
                      ))}
                    </div>

                    {/* Field selector for overwrite_selected */}
                    {deduplicateStrategy === 'overwrite_selected' && (
                      <div className="mt-3 p-3 rounded-2xl bg-card border border-brand-200">
                        <p className="text-xs font-medium text-foreground mb-2">Campos a sobrescribir:</p>
                        <div className="flex flex-wrap gap-2">
                          {targetFields
                            .filter((f) => mapping[f.field]?.length > 0 && !matchFields.includes(f.field))
                            .map((f) => {
                              const isSelected = overwriteFields.includes(f.field);
                              return (
                                <button
                                  key={f.field}
                                  type="button"
                                  onClick={() => {
                                    if (isSelected) {
                                      setOverwriteFields(overwriteFields.filter((x) => x !== f.field));
                                    } else {
                                      setOverwriteFields([...overwriteFields, f.field]);
                                    }
                                  }}
                                  className={cn(
                                    "px-4 py-2 rounded-full text-sm font-medium border transition-colors",
                                    isSelected
                                      ? "bg-brand-100 border-brand-400 text-brand-700"
                                      : "bg-muted border-border text-muted-foreground hover:border-brand-300 hover:text-brand-600"
                                  )}
                                >
                                  {isSelected && <span className="mr-1">✓</span>}
                                  {f.label}
                                </button>
                              );
                            })}
                        </div>
                        {overwriteFields.length === 0 && (
                          <p className="text-[10px] text-amber-600 mt-2">Selecciona al menos un campo para sobrescribir</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between px-6 py-3 shrink-0 border-t border-border">
                <Button variant="ghost" onClick={() => setStep("map")} className="gap-2 rounded-full text-muted-foreground">
                  <ArrowLeft className="h-4 w-4" /> Volver al mapeo
                </Button>
                <div className="flex items-center gap-3">
                  {validationResult.invalid > 0 && (
                    <p className="text-xs text-amber-600">
                      Los {validationResult.invalid} registros con errores se omitirán
                    </p>
                  )}
                  <Button onClick={handleGoToDeduplicate} size="lg" className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                    {matchFields.length > 0 ? "Verificar duplicados" : "Importar ahora"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Step: Deduplicate */}
          {step === "deduplicate" && deduplicateResult && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto p-6">
                {/* Summary */}
                <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-3xl border border-border bg-card p-5 text-center shadow-sm">
                    <p className="text-3xl font-extrabold tracking-tight text-foreground">{deduplicateResult.totalRows.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground mt-1">Filas en archivo</p>
                    {deduplicateResult.isEstimate && (
                      <p className="text-[10px] text-muted-foreground mt-0.5">Muestra: {deduplicateResult.totalSample} filas</p>
                    )}
                  </div>
                  <div className="rounded-3xl border border-green-200 bg-green-50 p-5 text-center dark:border-green-500/25 dark:bg-green-500/10">
                    <p className="text-3xl font-extrabold tracking-tight text-green-600 dark:text-green-400">~{deduplicateResult.new.toLocaleString()}</p>
                    <p className="text-xs text-green-600 mt-1">Nuevos registros</p>
                  </div>
                  <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-center dark:border-amber-500/25 dark:bg-amber-500/10">
                    <p className="text-3xl font-extrabold tracking-tight text-amber-600 dark:text-amber-400">~{deduplicateResult.duplicatesCount.toLocaleString()}</p>
                    <p className="text-xs text-amber-600 mt-1">Duplicados{deduplicateResult.isEstimate ? " (estimado)" : ""}</p>
                    {deduplicateResult.isEstimate && (
                      <p className="text-[10px] text-amber-500 mt-0.5">{deduplicateResult.sampleDupRate}% tasa de duplicación</p>
                    )}
                  </div>
                </div>

                {deduplicateResult.duplicates.length === 0 && (
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-green-50 border border-green-200 mb-6">
                    <CheckCircle className="h-5 w-5 text-green-500" />
                    <p className="text-sm text-green-700 font-medium">No se detectaron duplicados en la muestra analizada.</p>
                  </div>
                )}

                {/* Duplicates detail */}
                {deduplicateResult.duplicates.length > 0 && (
                  <div>
                    <h3 className="text-base font-extrabold text-foreground mb-2 flex items-center gap-2 tracking-tight">
                      <Copy className="h-4 w-4 text-amber-500" /> Muestra de duplicados detectados
                    </h3>
                    <div className="space-y-2">
                      {deduplicateResult.duplicates.map((dup, idx) => (
                        <div key={idx} className="rounded-2xl border border-amber-100 p-3 bg-amber-50/50">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-mono text-muted-foreground">Fila #{dup.rowNumber}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">
                              Match: {dup.matchedOn.join(", ")} ({Math.round(dup.confidence * 100)}%)
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                              <p className="text-xs text-muted-foreground mb-1">Entrante</p>
                              {isCompanies ? (
                                <>
                                  <p className="text-foreground">{String(dup.incoming.name || "—")}</p>
                                  <p className="text-muted-foreground font-mono">{String(dup.incoming.documentNumber || dup.incoming.phone || dup.incoming.email || "—")}</p>
                                </>
                              ) : (
                                <>
                                  <p className="text-foreground">{String(dup.incoming.firstName || "")} {String(dup.incoming.lastName || "")}</p>
                                  <p className="text-muted-foreground font-mono">{String((dup.incoming.phone ? `${dup.incoming.countryCode || ""} ${dup.incoming.phone}`.trim() : "") || dup.incoming.email || "—")}</p>
                                </>
                              )}
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground mb-1">Existente en BD</p>
                              {isCompanies ? (
                                <>
                                  <p className="text-foreground">{dup.existing.name}{dup.existing.city ? ` · ${dup.existing.city}` : ""}</p>
                                  <p className="text-muted-foreground font-mono">{dup.existing.documentNumber || dup.existing.phone || dup.existing.email || "—"}</p>
                                </>
                              ) : (
                                <>
                                  <p className="text-foreground">{dup.existing.firstName} {dup.existing.lastName}</p>
                                  <p className="text-muted-foreground font-mono">{(dup.existing.phone ? `${dup.existing.countryCode || ""} ${dup.existing.phone}`.trim() : "") || dup.existing.email || "—"}</p>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {deduplicateResult.duplicatesCount > deduplicateResult.duplicates.length && (
                      <p className="text-xs text-muted-foreground mt-3 text-center italic">
                        Se muestran {deduplicateResult.duplicates.length} ejemplos de ~{deduplicateResult.duplicatesCount.toLocaleString()} duplicados estimados.
                        La deduplicación completa se ejecutará al importar.
                      </p>
                    )}
                  </div>
                )}

                {/* Strategy reminder */}
                <div className="mt-4 p-3 rounded-2xl bg-blue-50 border border-blue-100">
                  <p className="text-xs text-blue-700">
                    <strong>Estrategia seleccionada:</strong>{" "}
                    {deduplicateStrategy === "merge_non_empty" && "Completar campos vacíos"}
                    {deduplicateStrategy === "overwrite" && "Sobrescribir con datos nuevos"}
                    {deduplicateStrategy === "keep_existing" && "Mantener registros existentes sin cambios"}
                    {deduplicateStrategy === "append_tags" && "Fusionar tags y completar vacíos"}
                    {deduplicateStrategy === "overwrite_selected" && `Sobrescribir: ${overwriteFields.join(", ") || "ninguno"}`}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between px-6 py-3 shrink-0 border-t border-border">
                <Button variant="ghost" onClick={() => setStep("validate")} className="gap-2 rounded-full text-muted-foreground">
                  <ArrowLeft className="h-4 w-4" /> Volver
                </Button>
                <Button onClick={handleExecuteImport} size="lg" className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                  Ejecutar importación <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Step: Processing */}
          {step === "processing" && (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center max-w-md">
                <Loader2 className="h-12 w-12 text-brand-600 animate-spin mx-auto mb-4" />
                <h2 className="text-xl font-bold text-foreground mb-2">Procesando importación...</h2>
                {importJob && (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Fase: <span className="font-medium text-foreground">{importJob.currentPhase || "iniciando"}</span>
                    </p>
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-brand-600 h-2 rounded-full transition-all duration-500"
                        style={{ width: `${importJob.progress}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{importJob.progress}% completado</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Step: Success */}
          {step === "success" && importJob && (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center py-10 px-8 rounded-xl max-w-lg w-full">
                {importJob.status === "failed" ? (
                  <>
                    <XCircle className="h-14 w-14 text-red-500 mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-red-600">Importación fallida</h2>
                    <p className="text-sm text-muted-foreground mt-2">{importJob.errorMessage || "Error desconocido"}</p>
                  </>
                ) : (
                  <>
                    <CheckCircle className="h-14 w-14 text-accent-500 mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-accent-600">
                      {importJob.status === "completed_with_errors" ? "Importación con advertencias" : "Importación Exitosa"}
                    </h2>
                  </>
                )}

                {/* Metrics */}
                {importJob.status !== "failed" && (
                  <div className="grid grid-cols-3 gap-3 mt-6">
                    <div className="rounded-2xl bg-green-50 border border-green-200 p-3">
                      <p className="text-xl font-bold text-green-600">{importJob.createdRecords}</p>
                      <p className="text-xs text-green-600 mt-1">Creados</p>
                    </div>
                    <div className="rounded-2xl bg-blue-50 border border-blue-200 p-3">
                      <p className="text-xl font-bold text-blue-600">{importJob.updatedRecords}</p>
                      <p className="text-xs text-blue-600 mt-1">Actualizados</p>
                    </div>
                    <div className="rounded-2xl bg-muted border border-border p-3">
                      <p className="text-xl font-bold text-muted-foreground">{importJob.skippedRecords + importJob.errorRows}</p>
                      <p className="text-xs text-muted-foreground mt-1">Omitidos</p>
                    </div>
                  </div>
                )}

                {importJob.durationMs && (
                  <p className="text-xs text-muted-foreground mt-4 flex items-center justify-center gap-1">
                    <Clock className="h-3 w-3" />
                    Completado en {(importJob.durationMs / 1000).toFixed(1)}s
                  </p>
                )}

                <div className="flex gap-3 justify-center mt-6">
                  <Button onClick={handleReset} variant="outline" size="lg" className="rounded-full px-6 font-semibold">Subir otro archivo</Button>
                  <Button onClick={() => navigate(backPath)} size="lg" className="rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                    {isCompanies ? "Ver empresas" : "Ver contactos"}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
