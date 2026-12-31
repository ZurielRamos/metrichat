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
import { CONTACT_TEMPLATE_CSV, PHASE_LABELS, PHASE_ORDER, STRATEGIES, detectFileIssues, downloadCsv, errorHint, suggestContactMapping, unmappedHeaders } from "./importHelp";
import { Callout, StepIntro } from "@/components/import/StepIntro";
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
  Download,
  FileSpreadsheet,
  Info,
  ListChecks,
  Users,
  Sparkles,
  Star,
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
  // Concordancia: «1 contacto nuevo», «3 empresas nuevas».
  const countNoun = (n: number) => `${n.toLocaleString("es-CO")} ${n === 1 ? (isCompanies ? "empresa" : "contacto") : noun}`;
  const nuevo = (n: number) => (isCompanies ? (n === 1 ? "nueva" : "nuevas") : n === 1 ? "nuevo" : "nuevos");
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
  // De dónde salió el mapeo inicial: un mapeo guardado con las mismas columnas o la sugerencia por nombre.
  const [preloadSource, setPreloadSource] = useState<"template" | "suggested">("template");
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
        if (!template) {
          // Primera vez con estas columnas: se propone un mapeo por el nombre de cada una.
          const suggested = isCompanies ? suggestMapping(parseResult.headers, targetFields) : suggestContactMapping(parseResult.headers, targetFields);
          setPreloadSource("suggested");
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
          setPreloadSource("template");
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
    { key: "map", label: "Asignar campos", icon: GitCompareArrows },
    { key: "validate", label: "Validar", icon: ShieldCheck },
    { key: "deduplicate", label: "Duplicados", icon: Copy },
    { key: "success", label: "Listo", icon: CheckCircle },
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
            <div className="flex min-h-0 flex-1 flex-col overflow-auto">
              <StepIntro step={1} total={6} icon={Upload} title="Sube tu archivo">
                Usa un archivo de Excel (.xlsx, .xls) o CSV con {isCompanies ? "una empresa" : "un contacto"} por fila. Antes de guardar nada te mostraremos los datos para que los revises, así que puedes probar con tranquilidad.
              </StepIntro>
              <div className="grid flex-1 gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="flex flex-col justify-center">
                  <FileUploader onFileSelected={handleFileSelected} isLoading={isLoading} />
                  <p className="mt-3 text-center text-xs text-muted-foreground">El archivo se guarda solo de forma temporal, para esta importación.</p>
                </div>
                <aside className="space-y-4">
                  <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
                    <h3 className="flex items-center gap-2 text-sm font-extrabold tracking-tight text-foreground">
                      <ListChecks className="h-4 w-4 text-accent-600" /> Cómo preparar el archivo
                    </h3>
                    <ol className="mt-3 space-y-2.5 text-sm text-muted-foreground">
                      {(isCompanies
                        ? [
                            <>La <strong className="text-foreground">primera fila</strong> lleva los títulos de las columnas (Nombre, NIT, Ciudad...).</>,
                            <>Una <strong className="text-foreground">empresa por fila</strong>. Para sucursales, escribe el nombre de la empresa matriz en la columna «Matriz».</>,
                            <>Incluye el <strong className="text-foreground">NIT o documento</strong> si lo tienes: es la forma más segura de no crear empresas repetidas.</>,
                          ]
                        : [
                            <>La <strong className="text-foreground">primera fila</strong> lleva los títulos de las columnas: Nombre, Teléfono, Email...</>,
                            <>Un <strong className="text-foreground">contacto por fila</strong>, y cada uno con al menos un <strong className="text-foreground">teléfono o un email</strong>.</>,
                            <>Escribe los teléfonos con su <strong className="text-foreground">indicativo</strong> (+57 300 123 4567) o elígelo para todos en el paso 3.</>,
                            <>Las <strong className="text-foreground">etiquetas</strong> van en una sola columna, separadas por punto y coma (vip;festival).</>,
                          ]
                      ).map((t, i) => (
                        <li key={i} className="flex gap-2.5">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-50 text-[11px] font-bold text-accent-700 dark:bg-accent-500/15 dark:text-accent-300">{i + 1}</span>
                          <span>{t}</span>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      onClick={() => (isCompanies ? downloadCsv(TEMPLATE_CSV, "plantilla-empresas.csv") : downloadCsv(CONTACT_TEMPLATE_CSV, "plantilla-contactos.csv"))}
                      className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground shadow-sm transition hover:border-brand-300 hover:bg-muted"
                    >
                      <Download className="h-4 w-4" /> Descargar plantilla de ejemplo
                    </button>
                  </div>
                  <div className="rounded-3xl border border-border bg-muted/30 p-5">
                    <h3 className="flex items-center gap-2 text-sm font-extrabold tracking-tight text-foreground">
                      <FileSpreadsheet className="h-4 w-4 text-accent-600" /> Así se ve un archivo listo
                    </h3>
                    <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card text-[11px]">
                      <table className="w-full">
                        <thead className="bg-muted text-muted-foreground">
                          <tr>{(isCompanies ? ["Nombre", "NIT", "Ciudad"] : ["Nombre", "Teléfono", "Email"]).map((h) => <th key={h} className="px-2.5 py-1.5 text-left font-bold">{h}</th>)}</tr>
                        </thead>
                        <tbody className="text-foreground">
                          {(isCompanies
                            ? [["La 14", "900123456", "Cali"], ["Éxito Norte", "890900608", "Medellín"]]
                            : [["Laura", "+57 300 123 4567", "laura@gmail.com"], ["Carlos", "+52 55 1234 5678", ""]]
                          ).map((r, i) => (
                            <tr key={i} className="border-t border-border">{r.map((c, j) => <td key={j} className="px-2.5 py-1.5">{c || <span className="text-muted-foreground/50">vacío</span>}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">Las columnas pueden tener otros nombres y venir en cualquier orden: en el paso 3 eliges qué es cada una.</p>
                  </div>
                </aside>
              </div>
            </div>
          )}

          {/* Step: Preview */}
          {step === "preview" && parseResult && (() => {
            const issues = detectFileIssues(parseResult.headers, parseResult.preview);
            return (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <StepIntro
                step={2}
                total={6}
                icon={Eye}
                title="Revisa que el archivo se leyó bien"
                tips={[
                  "¿Los títulos de la tabla son los de tus columnas? Si ves datos en lugar de títulos, a tu archivo le falta la primera fila de títulos.",
                  "¿Las tildes y la ñ se ven bien? Si no, guarda el archivo como «CSV UTF-8» o súbelo en Excel (.xlsx).",
                  `¿Coincide el número de filas? Tu archivo tiene ${parseResult.totalRows.toLocaleString("es-CO")} ${parseResult.totalRows === 1 ? "fila" : "filas"} de datos (sin contar los títulos).`,
                ]}
              >
                Aquí ves las primeras filas tal como las leímos. Todavía no se ha guardado nada.
              </StepIntro>
              {issues.length > 0 && (
                <div className="shrink-0 space-y-2 px-6 pt-4">
                  {issues.map((it) => (
                    <Callout key={it.kind} tone={it.kind === "empty-column" ? "info" : "warning"} icon={it.kind === "empty-column" ? Info : AlertTriangle} title={it.message}>
                      {it.hint}
                    </Callout>
                  ))}
                </div>
              )}
              <div className="flex-1 min-h-0 overflow-auto">
                <DataPreview headers={parseResult.headers} preview={parseResult.preview} totalRows={parseResult.totalRows} />
              </div>
              <div className="flex justify-between px-4 py-3 shrink-0 border-t border-border">
                <Button onClick={handleReset} variant="outline" size="lg" className="gap-2 rounded-full px-6 font-semibold">
                  <Upload className="h-4 w-4" /> Subir otro archivo
                </Button>
                <Button onClick={handleGoToMapping} size="lg" className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                  Se ve bien, continuar <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            );
          })()}

          {/* Step: Map */}
          {step === "map" && parseResult && (() => {
            const unmapped = unmappedHeaders(parseResult.headers, mapping);
            return (
            <div className="flex-1 min-h-0 flex flex-col overflow-auto">
              <StepIntro
                step={3}
                total={6}
                icon={GitCompareArrows}
                title="Indica qué contiene cada columna"
                tips={[
                  "Arrastra una columna de la izquierda y suéltala sobre el campo donde debe guardarse. Para quitarla, toca la ✕.",
                  isCompanies
                    ? "Los campos con * son obligatorios. El nombre de la empresa es imprescindible."
                    : "Los campos con * son obligatorios. Cada contacto necesita al menos un teléfono o un email.",
                  "El botón del rayo, junto a cada campo, transforma el valor antes de guardarlo: unir nombre y apellido, separar textos, cambiar mayúsculas...",
                ]}
              >
                Tus columnas pueden llamarse como quieras. Aquí decides en qué campo de Metri.chat se guarda cada una. Las columnas que no asignes no se importan.
              </StepIntro>
              {(preloadedFields > 0 || unmapped.length > 0) && (
                <div className="shrink-0 space-y-2 px-6 pt-4">
                  {preloadedFields > 0 && (
                    <Callout
                      tone="success"
                      icon={Sparkles}
                      title={
                        preloadSource === "template"
                          ? `Usamos lo que asignaste la última vez con estas mismas columnas (${preloadedFields} ${preloadedFields === 1 ? "campo" : "campos"}).`
                          : `Sugerimos ${preloadedFields} ${preloadedFields === 1 ? "campo" : "campos"} por el nombre de tus columnas.`
                      }
                    >
                      Revísalos antes de seguir: puedes quitar cualquiera con la ✕ y arrastrar otra columna.
                    </Callout>
                  )}
                  {unmapped.length > 0 && (
                    <Callout tone="info" icon={Info} title={unmapped.length === 1 ? "1 columna no se importará" : `${unmapped.length} columnas no se importarán`}>
                      {unmapped.map((h) => `«${h}»`).join(", ")}. Si alguna te sirve, arrástrala a un campo.
                    </Callout>
                  )}
                </div>
              )}
              {!isCompanies && (
                <div className="grid shrink-0 gap-3 px-6 pt-4 lg:grid-cols-2">
                  <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-foreground">Estado de los contactos nuevos</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        La etapa en la que quedan los contactos que se creen, por ejemplo «lead» si todavía no te han comprado.
                        Si asignas una columna al campo Estado, se usa la de tu archivo.
                      </p>
                    </div>
                    <DropdownSelect
                      className="w-48"
                      value={defaultStatus}
                      onChange={setDefaultStatus}
                      options={statusOptions.map((s) => ({ value: s, label: s }))}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-foreground">Indicativo para teléfonos que no lo traen</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        Si tus teléfonos vienen sin + (300 123 4567), les ponemos este indicativo. Los que ya empiezan con + quedan igual.
                        Con «Ninguno», las filas con teléfono sin indicativo no se importan.
                      </p>
                    </div>
                    <DropdownSelect
                      className="w-60"
                      value={defaultCountryCode}
                      onChange={setDefaultCountryCode}
                      options={[
                        { value: "", label: "Ninguno (exigirlo en cada fila)" },
                        ...CONTACT_COUNTRY_CODES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
                      ]}
                    />
                  </div>
                </div>
              )}
              <div className="flex min-h-[600px] flex-1 flex-col">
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
            );
          })()}

          {/* Step: Validate */}
          {step === "validate" && validationResult && (() => {
            const sample = validationResult.sampleSize || Math.min(100, validationResult.totalRows);
            const isSample = sample < validationResult.totalRows;
            const warnings = validationResult.warnings ?? [];
            const fieldLabel = (key: string) => targetFields.find((f) => f.field === key)?.label ?? key;
            const recommendedMatch = isCompanies ? ["documentNumber"] : ["email", "phone", "documentNumber", "whatsappId"];
            const matchOptions = targetFields.filter(
              (f) => (mapping[f.field]?.length ?? 0) > 0 && (!isCompanies || COMPANY_MATCH_FIELDS.includes(f.field)),
            );
            const chip = (active: boolean) =>
              cn(
                "inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                active
                  ? "border-brand-500 bg-brand-600 text-white shadow-md shadow-brand-600/20"
                  : "border-border bg-card text-foreground hover:border-brand-300 hover:bg-muted",
              );
            return (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto">
                <StepIntro step={4} total={6} icon={ShieldCheck} title="Revisamos tus datos antes de guardarlos">
                  {isSample
                    ? <>Probamos las primeras <strong className="text-foreground">{sample}</strong> filas con lo que asignaste para encontrar problemas a tiempo. El archivo completo se revisa al importar. Todavía no se ha guardado nada.</>
                    : <>Probamos {validationResult.totalRows === 1 ? "la fila" : `las ${validationResult.totalRows} filas`} de tu archivo con lo que asignaste. Todavía no se ha guardado nada.</>}
                </StepIntro>
                <div className="space-y-6 p-6">
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <div className="rounded-3xl border border-border bg-card p-5 text-center shadow-sm">
                      <p className="text-3xl font-extrabold tracking-tight text-foreground">{validationResult.totalRows.toLocaleString("es-CO")}</p>
                      <p className="mt-1 text-xs font-semibold text-foreground">Filas en tu archivo</p>
                      <p className="text-[11px] text-muted-foreground">{isSample ? `Revisamos ${sample}` : "Revisamos todas"}</p>
                    </div>
                    <div className="rounded-3xl border border-green-200 bg-green-50 p-5 text-center dark:border-green-500/25 dark:bg-green-500/10">
                      <p className="text-3xl font-extrabold tracking-tight text-green-600 dark:text-green-400">{validationResult.valid}</p>
                      <p className="mt-1 text-xs font-semibold text-green-800 dark:text-green-300">Correctas</p>
                      <p className="text-[11px] text-green-700/80 dark:text-green-300/80">Listas para importar</p>
                    </div>
                    <div className="rounded-3xl border border-red-200 bg-red-50 p-5 text-center dark:border-red-500/25 dark:bg-red-500/10">
                      <p className="text-3xl font-extrabold tracking-tight text-red-600 dark:text-red-400">{validationResult.invalid}</p>
                      <p className="mt-1 text-xs font-semibold text-red-800 dark:text-red-300">Con errores</p>
                      <p className="text-[11px] text-red-700/80 dark:text-red-300/80">No se importarán</p>
                    </div>
                    <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-center dark:border-amber-500/25 dark:bg-amber-500/10">
                      <p className="text-3xl font-extrabold tracking-tight text-amber-600 dark:text-amber-400">{warnings.length}</p>
                      <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">Advertencias</p>
                      <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80">Se importan igual</p>
                    </div>
                  </div>

                  {validationResult.invalid === 0 && warnings.length === 0 ? (
                    <Callout tone="success" icon={CheckCircle} title={isSample ? `Las ${sample} filas que revisamos están bien.` : "Todas las filas están bien."}>
                      {isSample ? "Si en el resto del archivo aparece alguna fila con errores, se saltará y te lo contaremos al final." : "Puedes seguir con tranquilidad."}
                    </Callout>
                  ) : validationResult.invalid > 0 ? (
                    <Callout tone="warning" icon={AlertTriangle} title={validationResult.invalid === 1 ? `1 de ${sample} filas revisadas tiene errores y se saltará al importar.` : `${validationResult.invalid} de ${sample} filas revisadas tienen errores y se saltarán al importar.`}>
                      Las demás se importan normal. Si prefieres no perder esas filas, corrígelas en tu archivo con las indicaciones de abajo y vuelve a subirlo.
                    </Callout>
                  ) : null}

                  {validationResult.errors.length > 0 && (
                    <section>
                      <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground">
                        <XCircle className="h-4 w-4 text-red-500" /> Qué hay que corregir
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">La fila 1 es la primera debajo de los títulos (en Excel, la fila 2).</p>
                      <div className="mt-3 overflow-x-auto rounded-2xl border border-red-100 dark:border-red-500/25">
                        <table className="w-full text-xs">
                          <thead className="bg-red-50 dark:bg-red-500/10">
                            <tr>
                              {["Fila", "Campo", "Problema", "Valor en tu archivo", "Cómo corregirlo"].map((h) => (
                                <th key={h} className="px-3 py-2 text-left font-bold text-muted-foreground">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {validationResult.errors.slice(0, 20).map((err, idx) => (
                              <tr key={idx} className="border-t border-red-50 align-top dark:border-red-500/15">
                                <td className="px-3 py-2 font-mono text-muted-foreground">{err.rowNumber}</td>
                                <td className="px-3 py-2 font-semibold text-foreground">{fieldLabel(err.field)}</td>
                                <td className="px-3 py-2 text-red-600 dark:text-red-400">{err.message}</td>
                                <td className="px-3 py-2 font-mono text-muted-foreground">{err.originalValue || <span className="italic">vacío</span>}</td>
                                <td className="max-w-sm px-3 py-2 text-foreground">
                                  {errorHint(err.field, err.message)}
                                  {err.suggestedValue && <span className="mt-1 block text-green-700 dark:text-green-400">Sugerido: <span className="font-mono">{err.suggestedValue}</span></span>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {validationResult.errors.length > 20 && (
                          <div className="bg-red-50 px-3 py-2 text-center text-xs text-red-600 dark:bg-red-500/10 dark:text-red-300">
                            ...y {validationResult.errors.length - 20} errores más en la muestra
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                  {warnings.length > 0 && (
                    <section>
                      <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground">
                        <AlertTriangle className="h-4 w-4 text-amber-500" /> Para revisar (se importan igual)
                      </h3>
                      <div className="mt-3 overflow-x-auto rounded-2xl border border-amber-100 dark:border-amber-500/25">
                        <table className="w-full text-xs">
                          <thead className="bg-amber-50 dark:bg-amber-500/10">
                            <tr>
                              {["Fila", "Campo", "Advertencia", "Valor en tu archivo"].map((h) => (
                                <th key={h} className="px-3 py-2 text-left font-bold text-muted-foreground">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {warnings.slice(0, 10).map((w, idx) => (
                              <tr key={idx} className="border-t border-amber-50 dark:border-amber-500/15">
                                <td className="px-3 py-2 font-mono text-muted-foreground">{w.rowNumber}</td>
                                <td className="px-3 py-2 font-semibold text-foreground">{fieldLabel(w.field)}</td>
                                <td className="px-3 py-2 text-amber-700 dark:text-amber-400">{w.message}</td>
                                <td className="px-3 py-2 font-mono text-muted-foreground">{w.originalValue || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {/* Cómo reconocer registros que ya existen */}
                  <section className="rounded-3xl border border-border bg-card p-5 shadow-sm">
                    <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground">
                      <Users className="h-4 w-4 text-accent-600" /> {isCompanies ? "¿Cómo reconocemos las empresas que ya tienes?" : "¿Cómo reconocemos los contactos que ya tienes?"}
                    </h3>
                    <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                      {isCompanies
                        ? "Si una fila tiene el mismo valor que una empresa que ya existe en el campo que elijas, no se crea otra igual. Te recomendamos el NIT o documento: es único para cada empresa."
                        : "Si una fila tiene el mismo valor que un contacto que ya existe en el campo que elijas, no se crea otro igual. Te recomendamos el email, el teléfono o el documento: son únicos para cada persona. Evita el nombre, porque dos personas pueden llamarse igual."}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" onClick={() => setMatchFields([])} className={chip(matchFields.length === 0)}>
                        No revisar duplicados
                      </button>
                      {matchOptions.map((f) => (
                        <button key={f.field} type="button" onClick={() => setMatchFields([f.field])} className={chip(matchFields[0] === f.field)}>
                          {f.label}
                          {recommendedMatch.includes(f.field) && <Star className={cn("h-3.5 w-3.5", matchFields[0] === f.field ? "fill-white" : "fill-accent-400 text-accent-500")} />}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {matchFields.length === 0
                        ? `Con «No revisar duplicados» todas las filas se crean como ${noun} ${nuevo(2)}, aunque ya existan.`
                        : <>Solo aparecen los campos que asignaste. <Star className="inline h-3 w-3 fill-accent-400 text-accent-500" /> recomendado.</>}
                    </p>

                    {matchFields.length > 0 && (
                      <div className="mt-5 border-t border-border pt-5">
                        <p className="text-sm font-bold text-foreground">{isCompanies ? "Si una empresa ya existe, ¿qué hacemos?" : "Si un contacto ya existe, ¿qué hacemos?"}</p>
                        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {STRATEGIES.map((opt) => {
                            const active = deduplicateStrategy === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => setDeduplicateStrategy(opt.value)}
                                className={cn(
                                  "rounded-2xl border p-4 text-left transition-colors",
                                  active ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-700/20" : "border-border bg-card hover:border-brand-300 hover:bg-muted/50",
                                )}
                              >
                                <span className="flex items-center justify-between gap-2">
                                  <span className={cn("text-sm font-bold", active ? "text-brand-700 dark:text-brand-200" : "text-foreground")}>{opt.label}</span>
                                  {"recommended" in opt && opt.recommended && (
                                    <span className="shrink-0 rounded-full bg-accent-50 px-2 py-0.5 text-[10px] font-bold text-accent-700 dark:bg-accent-500/15 dark:text-accent-300">Recomendado</span>
                                  )}
                                </span>
                                <span className="mt-1 block text-xs text-muted-foreground">{opt.desc}</span>
                                <span className="mt-2 block rounded-xl bg-muted/60 px-2.5 py-1.5 text-[11px] leading-relaxed text-muted-foreground">Ejemplo: {opt.example}</span>
                              </button>
                            );
                          })}
                        </div>

                        {deduplicateStrategy === "overwrite_selected" && (
                          <div className="mt-4 rounded-2xl border border-border bg-muted/30 p-4">
                            <p className="text-sm font-bold text-foreground">¿Qué campos quieres reemplazar?</p>
                            <p className="text-xs text-muted-foreground">Los demás campos de los registros que ya existen no se tocan.</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              {targetFields
                                .filter((f) => mapping[f.field]?.length > 0 && !matchFields.includes(f.field))
                                .map((f) => {
                                  const isSelected = overwriteFields.includes(f.field);
                                  return (
                                    <button
                                      key={f.field}
                                      type="button"
                                      onClick={() =>
                                        setOverwriteFields(isSelected ? overwriteFields.filter((x) => x !== f.field) : [...overwriteFields, f.field])
                                      }
                                      className={chip(isSelected)}
                                    >
                                      {isSelected && <Check className="h-3.5 w-3.5" />}
                                      {f.label}
                                    </button>
                                  );
                                })}
                            </div>
                            {overwriteFields.length === 0 && (
                              <p className="mt-2 text-xs font-medium text-amber-600 dark:text-amber-400">Elige al menos un campo para reemplazar.</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                </div>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-3">
                <Button variant="ghost" onClick={() => setStep("map")} className="gap-2 rounded-full text-muted-foreground">
                  <ArrowLeft className="h-4 w-4" /> Volver a asignar campos
                </Button>
                <div className="flex items-center gap-3">
                  <p className="hidden text-xs text-muted-foreground sm:block">
                    {matchFields.length > 0 ? "Primero verás cuántos ya existen; todavía no se guarda nada." : "Se importará ahora, sin revisar duplicados."}
                  </p>
                  <Button
                    onClick={handleGoToDeduplicate}
                    disabled={isLoading || (matchFields.length > 0 && deduplicateStrategy === "overwrite_selected" && overwriteFields.length === 0)}
                    size="lg"
                    className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300"
                  >
                    {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                    {matchFields.length > 0 ? "Buscar duplicados" : "Importar ahora"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
            );
          })()}

          {/* Step: Deduplicate */}
          {step === "deduplicate" && deduplicateResult && (() => {
            const fieldLabel = (key: string) => targetFields.find((f) => f.field === key)?.label ?? key;
            const approx = deduplicateResult.isEstimate ? "unos " : "";
            const dupNoun = deduplicateResult.duplicatesCount === 1 ? "ya existe" : "ya existen";
            const effect = {
              merge_non_empty: "les completaremos los campos que tengan vacíos, sin cambiar lo que ya tienen",
              overwrite: "reemplazaremos sus datos con los de tu archivo",
              overwrite_selected: `actualizaremos solo ${overwriteFields.map(fieldLabel).join(", ") || "los campos elegidos"}`,
              keep_existing: "los dejaremos como están (esas filas se omiten)",
              append_tags: "les sumaremos las etiquetas del archivo y completaremos lo que tengan vacío",
            }[deduplicateStrategy];
            const strategyLabel = STRATEGIES.find((s) => s.value === deduplicateStrategy)?.label;
            // Esta cuenta incluye las filas con errores, que al importar se saltan.
            const upTo = (validationResult?.invalid ?? 0) > 0;
            return (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-auto">
                <StepIntro step={5} total={6} icon={Copy} title="Esto es lo que va a pasar">
                  {deduplicateResult.isEstimate
                    ? <>Comparamos {deduplicateResult.totalSample} filas de tu archivo (del inicio, la mitad y el final) con tus {noun} por <strong className="text-foreground">{matchFields.map(fieldLabel).join(", ")}</strong>. Por eso los números son aproximados: la revisión exacta se hace al importar.</>
                    : <>Comparamos tu archivo con tus {noun} por <strong className="text-foreground">{matchFields.map(fieldLabel).join(", ")}</strong>. Todavía no se ha guardado nada.</>}
                </StepIntro>
                <div className="space-y-6 p-6">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-3xl border border-border bg-card p-5 text-center shadow-sm">
                      <p className="text-3xl font-extrabold tracking-tight text-foreground">{deduplicateResult.totalRows.toLocaleString("es-CO")}</p>
                      <p className="mt-1 text-xs font-semibold text-foreground">Filas en tu archivo</p>
                    </div>
                    <div className="rounded-3xl border border-green-200 bg-green-50 p-5 text-center dark:border-green-500/25 dark:bg-green-500/10">
                      <p className="text-3xl font-extrabold tracking-tight text-green-600 dark:text-green-400">{deduplicateResult.isEstimate ? "~" : ""}{deduplicateResult.new.toLocaleString("es-CO")}</p>
                      <p className="mt-1 text-xs font-semibold text-green-800 dark:text-green-300">{isCompanies ? "Empresas nuevas" : "Contactos nuevos"}</p>
                      <p className="text-[11px] text-green-700/80 dark:text-green-300/80">{upTo ? "Como máximo: las filas con errores no se crean" : "Se crearán"}</p>
                    </div>
                    <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-center dark:border-amber-500/25 dark:bg-amber-500/10">
                      <p className="text-3xl font-extrabold tracking-tight text-amber-600 dark:text-amber-400">{deduplicateResult.isEstimate ? "~" : ""}{deduplicateResult.duplicatesCount.toLocaleString("es-CO")}</p>
                      <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">Ya existen</p>
                      <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80">{strategyLabel}</p>
                    </div>
                  </div>

                  <Callout tone="info" icon={ListChecks} title="En resumen">
                    {deduplicateResult.new > 0
                      ? <>Se {deduplicateResult.new === 1 && !approx && !upTo ? "creará" : "crearán"} {upTo ? "hasta " : approx}{countNoun(deduplicateResult.new)} {nuevo(deduplicateResult.new)}.</>
                      : <>No se creará {isCompanies ? "ninguna empresa nueva" : "ningún contacto nuevo"}.</>}{" "}
                    {deduplicateResult.duplicatesCount === 0
                      ? <>No encontramos {isCompanies ? "ninguna" : "ninguno"} que ya tengas{deduplicateResult.isEstimate ? " en las filas que revisamos" : ""}.</>
                      : <>{approx ? "Unos " : ""}{deduplicateResult.duplicatesCount.toLocaleString("es-CO")} {dupNoun}: {effect}.</>}
                    {" "}Las filas con errores se saltan.
                  </Callout>

                  {deduplicateResult.duplicates.length > 0 && (
                    <section>
                      <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground">
                        <Copy className="h-4 w-4 text-amber-500" /> Algunos ejemplos de coincidencias
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">A la izquierda, la fila de tu archivo; a la derecha, lo que ya tienes en Metri.chat.</p>
                      <div className="mt-3 space-y-2">
                        {deduplicateResult.duplicates.map((dup, idx) => (
                          <div key={idx} className="rounded-2xl border border-amber-100 bg-amber-50/50 p-3 dark:border-amber-500/20 dark:bg-amber-500/5">
                            <div className="mb-2 flex items-center justify-between">
                              <span className="text-xs font-mono text-muted-foreground">Fila {dup.rowNumber}</span>
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                                Mismo {dup.matchedOn.map(fieldLabel).join(", ").toLowerCase()}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                              <div>
                                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">En tu archivo</p>
                                {isCompanies ? (
                                  <>
                                    <p className="text-foreground">{String(dup.incoming.name || "—")}</p>
                                    <p className="font-mono text-muted-foreground">{String(dup.incoming.documentNumber || dup.incoming.phone || dup.incoming.email || "—")}</p>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-foreground">{String(dup.incoming.firstName || "")} {String(dup.incoming.lastName || "")}</p>
                                    <p className="font-mono text-muted-foreground">{String((dup.incoming.phone ? `${dup.incoming.countryCode || ""} ${dup.incoming.phone}`.trim() : "") || dup.incoming.email || "—")}</p>
                                  </>
                                )}
                              </div>
                              <div>
                                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Ya en Metri.chat</p>
                                {isCompanies ? (
                                  <>
                                    <p className="text-foreground">{dup.existing.name}{dup.existing.city ? ` · ${dup.existing.city}` : ""}</p>
                                    <p className="font-mono text-muted-foreground">{dup.existing.documentNumber || dup.existing.phone || dup.existing.email || "—"}</p>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-foreground">{dup.existing.firstName} {dup.existing.lastName}</p>
                                    <p className="font-mono text-muted-foreground">{(dup.existing.phone ? `${dup.existing.countryCode || ""} ${dup.existing.phone}`.trim() : "") || dup.existing.email || "—"}</p>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {deduplicateResult.duplicatesCount > deduplicateResult.duplicates.length && (
                        <p className="mt-3 text-center text-xs text-muted-foreground">
                          Mostramos {deduplicateResult.duplicates.length} de {approx}{deduplicateResult.duplicatesCount.toLocaleString("es-CO")} coincidencias.
                        </p>
                      )}
                    </section>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-3">
                <Button variant="ghost" onClick={() => setStep("validate")} className="gap-2 rounded-full text-muted-foreground">
                  <ArrowLeft className="h-4 w-4" /> Cambiar qué hacer con los duplicados
                </Button>
                <Button onClick={handleExecuteImport} disabled={isLoading} size="lg" className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                  Importar {noun} <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
            );
          })()}

          {/* Step: Processing */}
          {step === "processing" && (() => {
            const isParsing = importJob?.status === "parsing";
            const phaseIdx = importJob?.currentPhase ? PHASE_ORDER.indexOf(importJob.currentPhase) : -1;
            const progress = Math.max(0, Math.min(100, importJob?.progress ?? 0));
            return (
            <div className="flex flex-1 items-center justify-center overflow-auto p-6">
              <div className="w-full max-w-md text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                  <Loader2 className="h-7 w-7 animate-spin" />
                </span>
                <h2 className="mt-4 text-xl font-extrabold tracking-tight text-foreground">
                  {isParsing ? "Estamos leyendo tu archivo" : `Estamos importando tus ${noun}`}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {isParsing
                    ? "Como el archivo es grande, lo leemos en segundo plano. Al terminar verás sus primeras filas."
                    : "Esto puede tardar unos minutos si el archivo es grande."}
                </p>
                {!isParsing && (
                  <ol className="mt-6 space-y-2 text-left">
                    {PHASE_ORDER.filter((p) => p !== "parsing").map((p) => {
                      const idx = PHASE_ORDER.indexOf(p);
                      const done = phaseIdx > idx;
                      const current = phaseIdx === idx;
                      return (
                        <li key={p} className={cn("flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm", current ? "bg-accent-50 font-bold text-foreground dark:bg-accent-500/10" : done ? "text-foreground" : "text-muted-foreground")}>
                          <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", done ? "bg-accent-400 text-brand-900" : current ? "bg-accent-500/20 text-accent-600 dark:text-accent-300" : "bg-muted")}>
                            {done ? <Check className="h-3.5 w-3.5" /> : current ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                          </span>
                          {PHASE_LABELS[p]}
                        </li>
                      );
                    })}
                  </ol>
                )}
                <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-accent-400 transition-all duration-500" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{progress}% completado</p>
                <p className="mt-6 rounded-2xl bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  <Info className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
                  Puedes salir de esta página: el proceso sigue en segundo plano. Si vuelves a Importar {noun}, verás cómo va.
                </p>
              </div>
            </div>
            );
          })()}

          {/* Step: Success */}
          {step === "success" && importJob && (() => {
            const created = importJob.createdRecords ?? 0;
            const updated = importJob.updatedRecords ?? 0;
            const skipped = (importJob.skippedRecords ?? 0) + (importJob.errorRows ?? 0);
            const failed = importJob.status === "failed" || importJob.status === "cancelled";
            const parts = [
              created > 0 && `se ${created === 1 ? "creó" : "crearon"} ${countNoun(created)} ${nuevo(created)}`,
              updated > 0 && `se ${updated === 1 ? "actualizó" : "actualizaron"} ${countNoun(updated)} que ya ${updated === 1 ? "existía" : "existían"}`,
            ].filter(Boolean) as string[];
            return (
            <div className="flex flex-1 items-center justify-center overflow-auto p-6">
              <div className="w-full max-w-xl text-center">
                {failed ? (
                  <>
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400">
                      <XCircle className="h-7 w-7" />
                    </span>
                    <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-foreground">
                      {importJob.status === "cancelled" ? "La importación se canceló" : "La importación no se pudo completar"}
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground">{importJob.errorMessage || "Ocurrió un error inesperado."}</p>
                    <p className="mt-1 text-sm text-muted-foreground">Revisa el archivo y vuelve a intentarlo.</p>
                  </>
                ) : (
                  <>
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
                      <CheckCircle className="h-7 w-7" />
                    </span>
                    <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-foreground">
                      {created + updated > 0 ? `¡Listo! Tus ${noun} ya están en Metri.chat` : "Terminamos, pero no se guardó ningún registro"}
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {parts.length > 0 ? `En total ${parts.join(" y ")}.` : "Ninguna fila se pudo crear ni actualizar."}
                      {skipped > 0 && ` ${skipped.toLocaleString("es-CO")} ${skipped === 1 ? "fila quedó" : "filas quedaron"} sin importar.`}
                    </p>

                    <div className="mt-6 grid grid-cols-3 gap-3">
                      <div className="rounded-2xl border border-green-200 bg-green-50 p-3 dark:border-green-500/25 dark:bg-green-500/10">
                        <p className="text-2xl font-extrabold text-green-600 dark:text-green-400">{created.toLocaleString("es-CO")}</p>
                        <p className="mt-1 text-xs font-semibold text-green-800 dark:text-green-300">Creados</p>
                      </div>
                      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-3 dark:border-sky-500/25 dark:bg-sky-500/10">
                        <p className="text-2xl font-extrabold text-sky-600 dark:text-sky-400">{updated.toLocaleString("es-CO")}</p>
                        <p className="mt-1 text-xs font-semibold text-sky-800 dark:text-sky-300">Actualizados</p>
                      </div>
                      <div className="rounded-2xl border border-border bg-muted p-3">
                        <p className="text-2xl font-extrabold text-muted-foreground">{skipped.toLocaleString("es-CO")}</p>
                        <p className="mt-1 text-xs font-semibold text-muted-foreground">Sin importar</p>
                      </div>
                    </div>
                    {skipped > 0 && (
                      <p className="mt-3 text-left text-xs leading-relaxed text-muted-foreground">
                        <strong className="text-foreground">Sin importar</strong> son filas que no se guardaron:
                        {(importJob.errorRows ?? 0) > 0 && ` ${importJob.errorRows} con errores (por ejemplo, sin teléfono ni email o con un dato mal escrito)`}
                        {(importJob.errorRows ?? 0) > 0 && (importJob.skippedRecords ?? 0) > 0 && " y"}
                        {(importJob.skippedRecords ?? 0) > 0 && ` ${importJob.skippedRecords} que se omitieron, como los duplicados que elegiste no tocar`}
                        . Si las necesitas, corrígelas en tu archivo y vuelve a importarlo: {isCompanies ? "las empresas" : "los contactos"} que ya entraron no se duplicarán si revisas duplicados.
                      </p>
                    )}
                  </>
                )}

                {importJob.durationMs != null && importJob.durationMs > 0 && !failed && (
                  <p className="mt-4 flex items-center justify-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" /> {importJob.durationMs < 1000 ? "Tardó menos de un segundo" : `Tardó ${(importJob.durationMs / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} s`}
                  </p>
                )}

                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Button onClick={handleReset} variant="outline" size="lg" className="gap-2 rounded-full px-6 font-semibold">
                    <Upload className="h-4 w-4" /> {failed ? "Intentar de nuevo" : "Importar otro archivo"}
                  </Button>
                  {!failed && !isCompanies && (
                    <Button onClick={() => navigate(`/${slug}/comunicaciones/campanas`)} variant="outline" size="lg" className="rounded-full px-6 font-semibold">
                      Enviarles una campaña
                    </Button>
                  )}
                  <Button onClick={() => navigate(backPath)} size="lg" className="gap-2 rounded-full bg-accent-400 px-6 font-bold text-brand-900 shadow-md shadow-accent-500/25 hover:bg-accent-300">
                    {isCompanies ? "Ver empresas" : "Ver contactos"} <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
            );
          })()}
        </div>
      </motion.div>
    </div>
  );
}
