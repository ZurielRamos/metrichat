import { useState, useEffect, useMemo, useRef } from "react";
import { Plus, Search, Trash2, Loader2, X, AlertTriangle, CheckCircle2, Clock, Pause, XCircle, ChevronRight, Megaphone, Wrench, ShieldCheck, FileText, ChevronDown, Globe, HelpCircle, Type, ImageIcon, PlayCircle, Send, ExternalLink, Phone, PhoneCall, Copy, UserPlus, Upload, Settings2, PenLine, Tag, Info, ArrowRight, Lightbulb, ListChecks, Sparkles, Rocket } from "lucide-react";
import { createPortal } from "react-dom";
import { motion, MotionConfig } from "framer-motion";
import { api } from "@/services/api";
import {
  CATEGORIES, CategoryCard, Checklist, InfoBanner, NextSteps, ProcessTimeline, REJECTION_TIPS,
  SectionTitle, StepIntro, Tip, categoryInfo, type CheckItem,
} from "./whatsapp-templates/WizardParts";
import { LANGUAGES, FREQUENT_LANGUAGE_CODES } from "./whatsapp-templates/languages";
import { BodyEditor } from "./whatsapp-templates/BodyEditor";
import { renderWhatsAppText } from "./whatsapp-templates/whatsappFormat";
import { analyzeBody, analyzeHeader, sanitizeField, sanitizeNotice, type FieldKind } from "./whatsapp-templates/rules";

// Botón de plantilla en el estado local del editor.
type TemplateButton = {
  type: string;
  text: string;
  url?: string;
  phone_number?: string;
};

interface TemplateComponent {
  type: string;
  format?: string;
  text?: string;
  buttons?: TemplateButton[];
  example?: any;
}

interface Template {
  id: string;
  name: string;
  language: string;
  status: string;
  category: string;
  components: TemplateComponent[];
  quality_score?: { score: string };
  rejected_reason?: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  APPROVED: { label: "Activa", color: "bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-300 border-green-200 dark:border-green-500/25", icon: CheckCircle2 },
  PENDING: { label: "En revisión", color: "bg-yellow-50 dark:bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 border-yellow-200 dark:border-yellow-500/25", icon: Clock },
  REJECTED: { label: "Rechazada", color: "bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/25", icon: XCircle },
  PAUSED: { label: "Pausada", color: "bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/25", icon: Pause },
  DISABLED: { label: "Desactivada", color: "bg-muted text-foreground border-border", icon: XCircle },
};

const CATEGORY_COLORS: Record<string, string> = {
  MARKETING: "bg-purple-100 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300",
  UTILITY: "bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300",
  AUTHENTICATION: "bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

// Opciones del selector de idioma: «Más usados» primero y luego todos, con código y nombre en inglés para buscar.
const LANGUAGE_OPTIONS: SelectOpt[] = [
  ...FREQUENT_LANGUAGE_CODES.map((c) => LANGUAGES.find((l) => l.code === c)!).filter(Boolean).map((l) => ({ value: l.code, label: l.label, hint: l.code, keywords: l.en, group: "Más usados" })),
  ...LANGUAGES.filter((l) => !FREQUENT_LANGUAGE_CODES.includes(l.code)).map((l) => ({ value: l.code, label: l.label, hint: l.code, keywords: l.en, group: "Todos los idiomas" })),
];

// === CUSTOM SELECT (no native selects) ===
interface SelectOpt { value: string; label: string; /** texto pequeño a la derecha (p. ej. el código) */ hint?: string; /** palabras extra para la búsqueda */ keywords?: string; group?: string }
const normalizeText = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function CustomSelect({ value, onChange, options, placeholder, compact, searchable, searchPlaceholder }: {
  value: string; onChange: (v: string) => void;
  options: SelectOpt[];
  placeholder?: string; compact?: boolean;
  /** Muestra un buscador (autocompletado) dentro del menú. */
  searchable?: boolean; searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // Posición calculada al abrir: se despliega hacia arriba si abajo no cabe.
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number; up: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);
  const MENU_MAX = searchable ? 320 : 240;

  // Opciones visibles: filtradas por la búsqueda (sin tildes ni mayúsculas, por nombre, código o palabras clave).
  const filtered = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return options;
    const terms = q.split(/\s+/);
    return options.filter((o) => {
      const hay = normalizeText(`${o.label} ${o.value} ${o.keywords ?? ""}`);
      return terms.every((t) => hay.includes(t));
    });
  }, [options, query]);

  const place = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const GAP = 6;
    const MARGIN = 12;
    const wanted = Math.min(MENU_MAX, options.length * 34 + 8 + (searchable ? 52 : 0));
    const below = window.innerHeight - r.bottom - MARGIN;
    const above = r.top - MARGIN;
    // Arriba solo si abajo no cabe el menú completo y arriba hay más sitio.
    const up = below < wanted && above > below;
    const room = Math.max(140, (up ? above : below) - GAP);
    setPos({
      left: r.left,
      width: Math.max(r.width, 200),
      maxHeight: Math.min(MENU_MAX, room),
      up,
      ...(up ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
    });
  };

  const close = () => { setOpen(false); setQuery(""); };
  const toggle = () => {
    if (open) { close(); return; }
    place();
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (v: string) => { onChange(v); close(); };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
      close();
    };
    // Si la página se desplaza o cambia de tamaño, se recoloca el menú (no se queda flotando).
    const onMove = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      place();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Enfoca el buscador al abrir.
  useEffect(() => { if (open && searchable) setTimeout(() => inputRef.current?.focus(), 30); }, [open, searchable]);
  // Mantiene visible la opción resaltada.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, filtered.length]);
  useEffect(() => { setActive(0); }, [query]);

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(filtered.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (filtered[active]) pick(filtered[active].value); }
  };

  // Cabeceras de grupo solo cuando no hay búsqueda.
  const showGroups = !query.trim() && filtered.some((o) => o.group);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={toggle} aria-haspopup="listbox" aria-expanded={open} className={`flex items-center justify-between gap-2 rounded-lg border border-border text-sm text-foreground hover:bg-muted transition-colors ${open ? "border-brand-500 ring-2 ring-brand-200" : ""} ${compact ? "px-3 py-1.5 min-w-[120px]" : "w-full px-3 py-2.5"}`}>
        <span className={`truncate ${selected && selected.value !== "all" ? "text-foreground" : "text-muted-foreground"}`}>{selected?.label || placeholder}</span>
        <span className="flex shrink-0 items-center gap-2">
          {selected?.hint && <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{selected.hint}</span>}
          <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {/* El menú va en un portal con posición fija: ningún contenedor con scroll lo recorta. */}
      {open && pos && createPortal(
        <motion.div
          ref={menuRef}
          className="fixed z-[70] flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight, transformOrigin: pos.up ? "bottom" : "top" }}
          initial={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        >
          {searchable && (
            <div className="relative shrink-0 border-b border-border p-2">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKey}
                placeholder={searchPlaceholder || "Buscar…"}
                aria-label={searchPlaceholder || "Buscar"}
                className="w-full rounded-xl border border-border bg-background py-2.5 pl-8 pr-7 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-200"
              />
              {query && (
                <button type="button" onClick={() => { setQuery(""); inputRef.current?.focus(); }} aria-label="Limpiar búsqueda" className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <div ref={listRef} role="listbox" className="flex-1 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-1 px-3 py-6 text-center">
                <Search className="h-5 w-5 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">Sin resultados</p>
                <p className="text-sm text-muted-foreground">Prueba con otro nombre o con el código (por ejemplo «es_CO»).</p>
              </div>
            ) : (
              filtered.map((opt, i) => {
                const isSel = value === opt.value;
                const isActive = active === i;
                const header = showGroups && opt.group && filtered[i - 1]?.group !== opt.group;
                return (
                  <div key={opt.value}>
                    {header && <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">{opt.group}</p>}
                    <button
                      type="button" role="option" aria-selected={isSel} data-idx={i}
                      onClick={() => pick(opt.value)}
                      onMouseEnter={() => setActive(i)}
                      className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm transition-colors rounded-xl ${isActive ? "bg-muted" : ""} ${isSel ? "font-medium text-brand-800 dark:text-brand-200" : "text-foreground"}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {isSel ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <span className="h-3.5 w-3.5 shrink-0" />}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {opt.hint && <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{opt.hint}</span>}
                    </button>
                  </div>
                );
              })
            )}
          </div>
          {searchable && filtered.length > 0 && (
            <p className="shrink-0 border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground">
              {query.trim() ? `${filtered.length} de ${options.length}` : `${options.length} idiomas`} · ↑↓ para moverte, Enter para elegir
            </p>
          )}
        </motion.div>,
        document.body,
      )}
    </div>
  );
}
// === TOOLTIP ===
function Tooltip({ text }: { text: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative inline-flex">
      <button type="button" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)} onClick={() => setShow(!show)} className="p-0.5 rounded-full text-muted-foreground hover:text-muted-foreground hover:bg-muted transition-colors">
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {show && (
        <span className="absolute z-30 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 px-3 py-2 rounded-lg bg-gray-900 text-white text-[11px] leading-relaxed shadow-lg pointer-events-none">
          {text}
          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900" />
        </span>
      )}
    </span>
  );
}

// === ADD BUTTON DROPDOWN ===
function AddButtonDropdown({ onAdd }: { onAdd: (type: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const options = [
    { type: "QUICK_REPLY", label: "Respuesta preconfigurada", desc: "El cliente envía un texto predefinido al tocar", icon: Send },
    { type: "URL", label: "Ir al sitio web", desc: "Abre un enlace en el navegador del cliente", icon: ExternalLink },
    { type: "PHONE_NUMBER", label: "Llamar a número de teléfono", desc: "Inicia una llamada telefónica al número indicado", icon: Phone },
    { type: "COPY_CODE", label: "Copiar código de oferta", desc: "El cliente copia un código de descuento al portapapeles", icon: Copy },
  ];

  return (
    <div ref={ref} className="relative mt-3">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-border text-sm text-foreground hover:bg-muted font-semibold transition-colors">
        <Plus className="h-3.5 w-3.5" /> Agregar botón <ChevronDown className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute z-20 bottom-full left-0 mb-1 w-72 bg-card border border-border rounded-2xl shadow-xl p-1.5 overflow-hidden">
          {options.map(({ type, label, desc, icon: Icon }) => (
            <button key={type} onClick={() => { onAdd(type); setOpen(false); }} className="w-full flex items-start gap-3 px-4 py-2.5 text-left hover:bg-muted transition-colors rounded-xl">
              <Icon className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <p className="text-sm text-foreground font-medium">{label}</p>
                <p className="text-sm text-muted-foreground">{desc}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TemplatePreview({ headerType, headerText, bodyText, footerText, buttons, bodyExamples, headerExample, headerMediaPreview }: {
  headerType: string; headerText: string; bodyText: string; footerText: string;
  buttons: TemplateButton[];
  bodyExamples?: string[]; headerExample?: string; headerMediaPreview?: string;
}) {
  // Replace variables with example values in preview
  const replaceVars = (text: string, examples: string[]) => {
    return text.replace(/\{\{(\d+)\}\}/g, (_, n) => {
      const idx = parseInt(n) - 1;
      return examples[idx] || `{{${n}}}`;
    });
  };
  const previewBody = bodyExamples?.length ? replaceVars(bodyText, bodyExamples) : bodyText;
  const previewHeader = headerExample ? replaceVars(headerText, [headerExample]) : headerText;

  return (
    <div className="rounded-xl bg-[#e5ddd5] p-4 flex items-center justify-center min-h-[300px]">
      <div className="w-[260px]">
        <div className="bg-card rounded-lg shadow-sm p-3 space-y-1.5">
          {headerType === "text" && previewHeader && <p className="text-sm font-semibold text-foreground">{previewHeader}</p>}
          {headerType === "image" && (headerMediaPreview ? <img src={headerMediaPreview} alt="Header" className="w-full h-28 object-cover rounded" /> : <div className="h-28 bg-gray-200 rounded flex items-center justify-center text-xs text-muted-foreground">[Imagen]</div>)}
          {headerType === "video" && <div className="h-28 bg-gray-200 rounded flex items-center justify-center text-xs text-muted-foreground">[Video]</div>}
          {headerType === "document" && <div className="h-12 bg-muted rounded flex items-center justify-center text-xs text-muted-foreground">[Documento]</div>}
          {previewBody ? <p className="text-[13px] text-foreground whitespace-pre-wrap break-words">{renderWhatsAppText(previewBody)}</p> : <p className="text-[13px] text-muted-foreground italic">Cuerpo del mensaje...</p>}
          {footerText && <p className="text-sm text-muted-foreground">{footerText}</p>}
          <p className="text-[10px] text-muted-foreground text-right">11:59</p>
        </div>
        {buttons.length > 0 && (
          <div className="mt-1 space-y-0.5">
            {buttons.map((btn, i) => {
              // Icono mostrado a la izquierda del texto, replicando la vista de
              // Meta: cada botón usa el glifo de su acción.
              let Icon: any = null;
              if (btn.type === "URL") Icon = ExternalLink;
              else if (btn.type === "PHONE_NUMBER") Icon = Phone;
              else if (btn.type === "COPY_CODE") Icon = Copy;
              return (
                <div key={i} className="bg-card rounded-lg shadow-sm px-3 py-2 flex items-center justify-center gap-1.5 text-[13px] text-blue-600 font-medium">
                  {Icon && <Icon className="h-3.5 w-3.5" />}
                  <span>{btn.text || "Botón"}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// Entrada de cada paso del asistente: solo opacidad y desplazamiento (barato para la GPU).
const stepAnim = {
  initial: { opacity: 0, x: 14 },
  animate: { opacity: 1, x: 0 },
  transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
};
const wizardInput =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200";

// === CREATE TEMPLATE STEPPER ===
function CreateTemplateModal({ inboxId, onClose, onCreated }: { inboxId: string; onClose: () => void; onCreated: () => void }) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("MARKETING");
  const [language, setLanguage] = useState("es");
  const [headerType, setHeaderType] = useState<string>("none");
  const [headerText, setHeaderText] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [footerText, setFooterText] = useState("");
  const [buttons, setButtons] = useState<TemplateButton[]>([]);
  const [bodyExamples, setBodyExamples] = useState<string[]>([]);
  const [headerExample, setHeaderExample] = useState("");
  const [headerMediaHandle, setHeaderMediaHandle] = useState("");
  const [headerMediaPreview, setHeaderMediaPreview] = useState("");
  const [headerMediaUploading, setHeaderMediaUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Aviso breve cuando se quita algo que Meta no admite (emojis, formato, variables).
  const [notice, setNotice] = useState<{ key: string; msg: string } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clean = (kind: FieldKind, key: string, raw: string): string => {
    const r = sanitizeField(kind, raw);
    const msg = sanitizeNotice(kind, r);
    if (msg) {
      setNotice({ key, msg });
      clearTimeout(noticeTimer.current);
      noticeTimer.current = setTimeout(() => setNotice(null), 3500);
    }
    return r.value;
  };
  const noticeFor = (id: string) => notice?.key === id ? (
    <motion.p initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300" role="status">
      <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" /> {notice.msg}
    </motion.p>
  ) : null;
  const handleAddButton = (type: string) => {
    if (buttons.length >= 10) return;
    if (type === "URL") setButtons([...buttons, { type: "URL", text: "", url: "" }]);
    else if (type === "PHONE_NUMBER") setButtons([...buttons, { type: "PHONE_NUMBER", text: "", phone_number: "" }]);
    else if (type === "COPY_CODE") setButtons([...buttons, { type: "COPY_CODE", text: "" }]);
    else setButtons([...buttons, { type: "QUICK_REPLY", text: "" }]);
  };
  const handleRemoveButton = (i: number) => setButtons(buttons.filter((_, idx) => idx !== i));
  const handleUpdateButton = (i: number, field: string, value: string) => {
    const updated = [...buttons];
    // El código de «Copiar código» es libre (puede llevar _): solo se limpia el texto de los demás botones.
    (updated[i] as any)[field] = field === "text" && updated[i].type !== "COPY_CODE" ? clean("button", `button-${i}`, value) : value;
    setButtons(updated);
  };
  const canGoStep2 = name.trim().length > 0;
  const bodyIssues = analyzeBody(bodyText);
  const headerIssues = headerType === "text" ? analyzeHeader(headerText) : { errors: [], warnings: [] };
  const canGoStep3 = bodyText.trim().length > 0 && bodyIssues.errors.length === 0 && headerIssues.errors.length === 0;

  const handleCreate = async () => {
    setError(""); setSaving(true);
    try {
      const components: any[] = [];
      if (headerType === "text" && headerText.trim()) {
        const headerComp: any = { type: "HEADER", format: "TEXT", text: headerText.trim() };
        if (headerText.match(/\{\{\d+\}\}/g) && headerExample) {
          headerComp.example = { header_text: [headerExample] };
        }
        components.push(headerComp);
      } else if (headerType !== "none") {
        const headerComp: any = { type: "HEADER", format: headerType.toUpperCase() };
        if (headerMediaHandle) {
          headerComp.example = { header_handle: [headerMediaHandle] };
        }
        components.push(headerComp);
      }

      const bodyComp: any = { type: "BODY", text: bodyText.trim() };
      const bodyVars = bodyText.match(/\{\{\d+\}\}/g);
      if (bodyVars && bodyVars.length > 0) {
        const examples = bodyVars.map((_, i) => bodyExamples[i] || `ejemplo_${i + 1}`);
        bodyComp.example = { body_text: [examples] };
      }
      components.push(bodyComp);

      if (footerText.trim()) components.push({ type: "FOOTER", text: footerText.trim() });
      if (buttons.length > 0) {
        components.push({ type: "BUTTONS", buttons: buttons.map((b) => {
          if (b.type === "URL") return { type: "URL", text: b.text, url: b.url };
          if (b.type === "PHONE_NUMBER") return { type: "PHONE_NUMBER", text: b.text, phone_number: b.phone_number };
          if (b.type === "COPY_CODE") return { type: "COPY_CODE", example: b.text };
          return { type: "QUICK_REPLY", text: b.text };
        }) });
      }
      await api.post("/chats/whatsapp/templates", { inboxId, name: name.trim(), category, language, components });
      onCreated();
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Error al crear la plantilla");
    } finally { setSaving(false); }
  };

  const varCount = (bodyText.match(/\{\{\d+\}\}/g) || []).length;
  const missingExamples = varCount > 0 && Array.from({ length: varCount }).some((_, i) => !(bodyExamples[i] || "").trim());
  const emptyButtons = buttons.some((b) => !b.text.trim());
  const reviewChecks: CheckItem[] = [
    { ok: name.trim().length > 0, label: "Nombre y categoría definidos" },
    { ok: bodyText.trim().length > 0, label: "El mensaje tiene cuerpo" },
    varCount === 0
      ? { ok: true, label: "Sin variables: no hacen falta ejemplos" }
      : missingExamples
        ? { ok: false, warn: true, label: "Faltan ejemplos de variables", hint: "Vuelve al paso 2 y escribe un valor realista para cada variable. Sin ejemplos, Meta suele rechazarla." }
        : { ok: true, label: "Ejemplos de variables completos" },
    ...(["image", "video", "document"].includes(headerType) && !headerMediaHandle
      ? [{ ok: false, warn: true, label: "Falta el archivo de ejemplo del encabezado", hint: "Meta lo pide para aprobar plantillas con imagen, video o documento." } as CheckItem]
      : []),
    buttons.length === 0
      ? { ok: true, label: "Sin botones (opcional)" }
      : emptyButtons
        ? { ok: false, warn: true, label: "Hay botones sin texto", hint: "Escribe el texto de cada botón o quítalo." }
        : { ok: true, label: `${buttons.length} ${buttons.length === 1 ? "botón configurado" : "botones configurados"}` },
  ];
  const nextHint = step === 1 && !canGoStep2 ? "Escribe un nombre para continuar" : step === 2 && !canGoStep3 ? (!bodyText.trim() ? "Escribe el cuerpo del mensaje para continuar" : "Corrige los errores marcados para continuar") : "";
  const STEPS = [
    { n: 1, label: "Configurar plantilla" },
    { n: 2, label: "Editar plantilla" },
    { n: 3, label: "Enviar para revisión" },
  ];

  return (
    <MotionConfig reducedMotion="user">
    <motion.div className="fixed inset-0 z-50 bg-card flex flex-col" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
      {/* Header with stepper */}
      <div className="border-b border-border px-6 py-3 flex items-center justify-between shrink-0">
        <h2 className="text-base font-extrabold text-foreground tracking-tight">Crear plantilla</h2>
        <div className="flex items-center gap-0">
          {STEPS.map(({ n, label }, idx) => (
            <div key={n} className="flex items-center">
              {idx > 0 && <div className={`mx-1 h-0.5 w-6 rounded-full transition-colors duration-300 ${step >= n ? "bg-green-600" : "bg-border"}`} />}
              <button onClick={() => { if (n < step) setStep(n); }} className={`flex items-center gap-1.5 px-4 py-2 rounded-full transition-colors ${step === n ? "" : "hover:bg-muted"}`}>
                <span className={`h-5 w-5 rounded-full flex items-center justify-center text-[11px] font-semibold ${step === n ? "bg-brand-800 text-white" : step > n ? "bg-green-600 text-white" : "bg-muted text-muted-foreground"}`}>
                  {step > n ? <CheckCircle2 className="h-3 w-3" /> : n}
                </span>
                <span className={`text-xs font-medium hidden md:inline ${step === n ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
              </button>
            </div>
          ))}
        </div>
        <button onClick={onClose} className="p-1.5 rounded-full hover:bg-muted"><X className="h-4 w-4 text-muted-foreground" /></button>
      </div>

      {/* Body */}
      <div className="flex-1 flex overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-6 py-6">
          <div className="max-w-2xl mx-auto">
            {/* Step 1 */}
            {step === 1 && (
              <motion.div key="step1" {...stepAnim} className="space-y-7">
                <StepIntro icon={Settings2} title="Configura tu plantilla">
                  Dos decisiones rápidas: para qué la usarás y cómo se llamará.
                </StepIntro>
                <InfoBanner icon={Info} title="¿Qué es una plantilla?">
                  Es un mensaje que Meta aprueba antes de poder usarse. La necesitas para escribirle primero a un cliente o cuando pasaron más de 24 horas desde su último mensaje. Puede llevar variables (como el nombre) que se llenan con los datos de cada contacto.
                </InfoBanner>
                <section>
                  <SectionTitle n={1} icon={Megaphone} title="¿Para qué es esta plantilla?" required />
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {CATEGORIES.map((c) => (
                      <CategoryCard key={c.id} info={c} selected={category === c.id} onSelect={() => setCategory(c.id)} />
                    ))}
                  </div>
                  <motion.div key={category} className="mt-3" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
                    <InfoBanner icon={Lightbulb} tone="accent" title={`Con ${categoryInfo(category).label}`}>
                      {categoryInfo(category).explain}
                    </InfoBanner>
                  </motion.div>
                </section>
                <section>
                  <SectionTitle n={2} icon={Tag} title="Nombre e idioma" required />
                  <div className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground" htmlFor="tpl-name">Nombre de la plantilla</label>
                      <div className="relative">
                        <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <input id="tpl-name" type="text" value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))} placeholder="mi_plantilla" className={`${wizardInput} pl-9 font-mono`} />
                      </div>
                      {name.trim() ? (
                        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-green-700 dark:text-green-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Nombre válido
                        </p>
                      ) : (
                        <p className="mt-1.5 text-sm text-muted-foreground">Solo minúsculas, números y guiones bajos. Es el identificador interno: no podrás cambiarlo después.</p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-muted-foreground">Ideas:</span>
                        {categoryInfo(category).names.map((n) => (
                          <button key={n} type="button" onClick={() => setName(n)} className="rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:border-brand-300 hover:text-brand-800">{n}</button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground">Idioma</label>
                      <CustomSelect value={language} onChange={setLanguage} options={LANGUAGE_OPTIONS} placeholder="Selecciona idioma" searchable searchPlaceholder="Buscar idioma o código…" />
                      <p className="mt-1.5 flex items-start gap-1.5 text-sm text-muted-foreground">
                        <Globe className="mt-px h-3.5 w-3.5 shrink-0" />
                        Escribe para buscar entre {LANGUAGES.length} idiomas. Si atiendes en varios, crea después la misma plantilla en cada idioma.
                      </p>
                    </div>
                  </div>
                </section>
              </motion.div>
            )}
            {/* Step 2 */}
            {step === 2 && (
              <motion.div key="step2" {...stepAnim} className="space-y-5">
                <StepIntro icon={PenLine} title="Redacta tu mensaje">
                  Escribe lo que verá tu cliente. A la derecha ves cómo se verá en WhatsApp.
                </StepIntro>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${categoryInfo(category).tile}`}>
                    {(() => { const I = categoryInfo(category).icon; return <I className="h-3.5 w-3.5" />; })()}
                    {categoryInfo(category).label}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 font-mono font-medium text-foreground"><Tag className="h-3.5 w-3.5 text-muted-foreground" />{name}</span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 font-medium text-foreground"><Globe className="h-3.5 w-3.5 text-muted-foreground" />{LANGUAGES.find(l => l.code === language)?.label}</span>
                </div>
                {!bodyText.trim() && (
                  <div className="flex items-center gap-3 rounded-xl border border-dashed border-brand-300 bg-brand-50 p-3.5 dark:bg-brand-500/10">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-white"><Sparkles className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-foreground">¿No sabes por dónde empezar?</p>
                      <p className="text-sm text-muted-foreground">Carga un ejemplo de {categoryInfo(category).label.toLowerCase()} y edítalo a tu gusto.</p>
                    </div>
                    <button type="button" onClick={() => { const smp = categoryInfo(category).sample; setBodyText(smp.body); setBodyExamples(smp.examples); if (smp.footer && !footerText) setFooterText(smp.footer); }} className="shrink-0 rounded-full px-4 py-2 text-sm transition-colors bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">Usar ejemplo</button>
                  </div>
                )}
                {/* Header section */}
                <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
                  <SectionTitle n={1} icon={ImageIcon} title="Encabezado" optional tooltip={<Tooltip text="El encabezado aparece en la parte superior del mensaje. Puede ser texto corto o contenido multimedia que capture la atención." />} />
                  <p className="text-sm text-muted-foreground mb-3">Agrega un título o contenido multimedia que se muestra encima del cuerpo del mensaje.</p>
                  <div className="flex gap-2 mb-3 flex-wrap">
                    {([
                      { key: "none", label: "Ninguno", icon: XCircle },
                      { key: "text", label: "Texto", icon: Type },
                      { key: "image", label: "Imagen", icon: ImageIcon },
                      { key: "video", label: "Video", icon: PlayCircle },
                      { key: "document", label: "Documento", icon: FileText },
                    ] as const).map(({ key, label, icon: Icon }) => (
                      <button key={key} onClick={() => setHeaderType(key)} className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border transition-colors ${headerType === key ? "border-brand-500 bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-200" : "border-border text-muted-foreground hover:bg-muted"}`}>
                        <Icon className="h-3.5 w-3.5" />
                        {label}
                      </button>
                    ))}
                  </div>
                  {headerType === "text" && (
                    <div>
                      <input type="text" value={headerText} onChange={(e) => setHeaderText(clean("header", "header", e.target.value))} placeholder="Ej: ¡Hola! Tenemos una oferta para ti" maxLength={60} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                      <div className="flex justify-between mt-1">
                        <p className="text-[10px] text-muted-foreground">Texto breve y llamativo. Máximo 60 caracteres.</p>
                        <span className="text-[10px] text-muted-foreground">{headerText.length}/60</span>
                      </div>
                      {noticeFor("header")}
                      {headerIssues.errors.map((it) => <p key={it.message} className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 dark:text-red-400"><XCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {it.message}</p>)}
                      <p className="mt-1 text-[10px] text-muted-foreground">Sin emojis ni formato (* _ ~): el encabezado se muestra como texto simple.</p>
                      {headerText.match(/\{\{\d+\}\}/g) && (
                        <div className="mt-2 flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground font-mono shrink-0">{"{{1}}"}</span>
                          <input type="text" value={headerExample} onChange={(e) => setHeaderExample(clean("header", "header", e.target.value))} placeholder="Ejemplo para la variable del encabezado" className="flex-1 px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                        </div>
                      )}
                    </div>
                  )}
                  {["image", "video", "document"].includes(headerType) && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">Sube un archivo de ejemplo. Meta lo revisará como parte de la aprobación de la plantilla.</p>
                      {headerMediaPreview && headerType === "image" ? (
                        <div className="relative w-fit">
                          <img src={headerMediaPreview} alt="Preview" className="h-24 rounded-lg border border-border object-cover" />
                          <button onClick={() => { setHeaderMediaHandle(""); setHeaderMediaPreview(""); }} className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-red-500 text-white flex items-center justify-center"><X className="h-3 w-3" /></button>
                        </div>
                      ) : headerMediaHandle ? (
                        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-green-50 dark:bg-green-500/10 border border-green-200 dark:border-green-500/25">
                          <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" />
                          <p className="text-xs text-green-700 dark:text-green-300">Archivo subido correctamente</p>
                          <button onClick={() => { setHeaderMediaHandle(""); setHeaderMediaPreview(""); }} className="ml-auto p-1 rounded-full hover:bg-green-100 dark:hover:bg-green-500/20 text-green-600 dark:text-green-400"><X className="h-3 w-3" /></button>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center p-4 rounded-lg border-2 border-dashed border-border hover:border-brand-400 hover:bg-brand-50/20 cursor-pointer transition-colors">
                          {headerMediaUploading ? (
                            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                          ) : (
                            <>
                              <Upload className="h-5 w-5 text-muted-foreground mb-1" />
                              <p className="text-xs text-muted-foreground font-medium">
                                {headerType === "image" ? "Subir imagen (JPG, PNG)" : headerType === "video" ? "Subir video (MP4)" : "Subir documento (PDF)"}
                              </p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">Arrastra o haz clic para seleccionar</p>
                            </>
                          )}
                          <input type="file" className="hidden" accept={headerType === "image" ? "image/jpeg,image/png" : headerType === "video" ? "video/mp4" : "application/pdf"} onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setHeaderMediaUploading(true);
                            try {
                              if (headerType === "image") setHeaderMediaPreview(URL.createObjectURL(file));
                              const formData = new FormData();
                              formData.append("file", file);
                              formData.append("inboxId", inboxId);
                              const { data } = await api.post("/chats/whatsapp/templates/upload-media", formData);
                              setHeaderMediaHandle(data.handle);
                            } catch (err: any) {
                              setError(err.response?.data?.message || "Error al subir archivo");
                              setHeaderMediaPreview("");
                            } finally { setHeaderMediaUploading(false); }
                          }} />
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Body section */}
                <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
                  <SectionTitle n={2} icon={Type} title="Cuerpo" required tooltip={<Tooltip text="El cuerpo es el contenido principal que verá tu cliente. Usa variables como {{1}} para personalizar cada mensaje con datos del contacto (nombre, número de pedido, etc)." />} />
                  <p className="text-sm text-muted-foreground mb-3">Escribe el contenido principal de tu mensaje. Usa variables para personalizar con datos de cada contacto.</p>
                  <Tip>Una variable como <span className="font-mono font-semibold text-foreground">{"{{1}}"}</span> se reemplaza por un dato de cada contacto (por ejemplo su nombre). «Agregar variable» la inserta donde tienes el cursor. No pueden ir al principio ni al final del mensaje.</Tip>
                  <BodyEditor
                    value={bodyText}
                    analysis={bodyIssues}
                    placeholder="Ej: Hola {{1}}, tu pedido #{{2}} está listo para recoger en nuestra tienda. ¡Te esperamos!"
                    onChange={(v, meta) => {
                      setBodyText(v);
                      if (meta?.insertedVarIndex !== undefined) {
                        const at = meta.insertedVarIndex;
                        setBodyExamples((prev) => { const next = [...prev]; next.splice(at, 0, ""); return next; });
                      }
                    }}
                  />
                  {bodyText.match(/\{\{\d+\}\}/g) && (
                    <div className="mt-3 p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/25 space-y-2">
                      <p className="text-[11px] text-blue-800 dark:text-blue-300 font-medium">Valores de ejemplo para las variables</p>
                      <p className="text-[10px] text-blue-600 dark:text-blue-400 mb-2">Meta requiere ejemplos para aprobar la plantilla. Escribe un valor representativo para cada variable.</p>
                      <div className="space-y-1.5">
                        {(bodyText.match(/\{\{\d+\}\}/g) || []).map((v, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <span className="text-[11px] text-blue-700 font-mono w-10 shrink-0">{v}</span>
                            <input
                              type="text"
                              value={bodyExamples[i] || ""}
                              onChange={(e) => { const u = [...bodyExamples]; u[i] = e.target.value; setBodyExamples(u); }}
                              placeholder={i === 0 ? "Ej: Juan" : i === 1 ? "Ej: 12345" : `Ejemplo para ${v}`}
                              className="flex-1 px-3.5 py-2.5 rounded-xl border border-blue-200 bg-card text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 focus:border-brand-500"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer section */}
                <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
                  <SectionTitle n={3} icon={Info} title="Pie de página" optional tooltip={<Tooltip text="El pie de página aparece debajo del cuerpo en texto gris pequeño. Útil para disclaimers o información legal." />} />
                  <p className="text-sm text-muted-foreground mb-3">Texto breve que aparece al final del mensaje en gris. Ideal para notas o avisos legales.</p>
                  <input type="text" value={footerText} onChange={(e) => setFooterText(clean("footer", "footer", e.target.value))} placeholder="Ej: No responder a este mensaje" maxLength={60} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                  <div className="flex items-start justify-between gap-3 mt-1">
                    <div>{noticeFor("footer")}<p className="text-[10px] text-muted-foreground">Texto simple, sin variables.</p></div>
                    <span className="text-[10px] text-muted-foreground">{footerText.length}/60</span>
                  </div>
                </div>

                {/* Buttons section */}
                <div className="bg-card rounded-3xl border border-border p-6 shadow-sm">
                  <SectionTitle n={4} icon={ExternalLink} title="Botones" optional tooltip={<Tooltip text="Los botones permiten al cliente realizar acciones con un solo toque: responder, visitar un sitio web, llamar, copiar un código de oferta." />} />
                  <p className="text-sm text-muted-foreground mb-3">Crea botones para que los clientes puedan responder tu mensaje o realizar una acción. Si agregas más de 3, aparecerán en forma de lista. El texto de los botones va sin emojis ni formato.</p>
                  <div className="space-y-3">
                    {buttons.map((btn, i) => (
                      <div key={i} className="p-3 rounded-2xl border border-border bg-muted/30">
                        {noticeFor(`button-${i}`)}
                        {/* URL Button */}
                        {btn.type === "URL" && (
                          <div>
                            <p className="text-sm text-muted-foreground font-medium mb-2">Ir al sitio web</p>
                            <div className="flex items-start gap-2">
                              <div className="flex-1 space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">Texto del botón</label>
                                    <div className="relative">
                                      <input type="text" value={btn.text} onChange={(e) => handleUpdateButton(i, "text", e.target.value)} placeholder="Visit website" maxLength={25} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">{btn.text.length}/25</span>
                                    </div>
                                  </div>
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">Tipo de URL</label>
                                    <CustomSelect value={btn.phone_number || "dynamic"} onChange={(v) => handleUpdateButton(i, "phone_number", v)} options={[{ value: "static", label: "Estática" }, { value: "dynamic", label: "Dinámica" }]} compact />
                                  </div>
                                </div>
                                <div>
                                  <label className="text-[10px] text-muted-foreground mb-0.5 block">URL del sitio web</label>
                                  <input type="text" value={btn.url || ""} onChange={(e) => handleUpdateButton(i, "url", e.target.value)} placeholder="https://www.ejemplo.com/{{1}}" className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                                </div>
                              </div>
                              <button onClick={() => handleRemoveButton(i)} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500 mt-4"><X className="h-4 w-4" /></button>
                            </div>
                          </div>
                        )}
                        {/* Phone Number Button */}
                        {btn.type === "PHONE_NUMBER" && (
                          <div>
                            <p className="text-sm text-muted-foreground font-medium mb-2">Llamar a número de teléfono</p>
                            <div className="flex items-start gap-2">
                              <div className="flex-1">
                                <div className="grid grid-cols-[1fr_1fr_1fr] gap-2">
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">Texto del botón</label>
                                    <div className="relative">
                                      <input type="text" value={btn.text} onChange={(e) => handleUpdateButton(i, "text", e.target.value)} placeholder="Llamar" maxLength={25} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">{btn.text.length}/25</span>
                                    </div>
                                  </div>
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">País</label>
                                    <CustomSelect value="CO" onChange={() => {}} options={[{ value: "CO", label: "CO +57" }, { value: "US", label: "US +1" }, { value: "MX", label: "MX +52" }, { value: "ES", label: "ES +34" }]} compact />
                                  </div>
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">Número de teléfono</label>
                                    <div className="relative">
                                      <input type="text" value={btn.phone_number || ""} onChange={(e) => handleUpdateButton(i, "phone_number", e.target.value)} placeholder="3001234567" maxLength={20} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">{(btn.phone_number || "").length}/20</span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <button onClick={() => handleRemoveButton(i)} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500 mt-4"><X className="h-4 w-4" /></button>
                            </div>
                          </div>
                        )}
                        {/* Copy Code Button */}
                        {btn.type === "COPY_CODE" && (
                          <div>
                            <p className="text-sm text-muted-foreground font-medium mb-2">Copiar código de oferta</p>
                            <div className="flex items-start gap-2">
                              <div className="flex-1">
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">Texto del botón</label>
                                    <input type="text" value="Copy offer code" disabled className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm bg-muted text-muted-foreground focus:border-brand-500" />
                                  </div>
                                  <div>
                                    <label className="text-[10px] text-muted-foreground mb-0.5 block">Código de oferta</label>
                                    <div className="relative">
                                      <input type="text" value={btn.text} onChange={(e) => handleUpdateButton(i, "text", e.target.value)} placeholder="Ingresa una muestra" maxLength={20} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">{btn.text.length}/20</span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <button onClick={() => handleRemoveButton(i)} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500 mt-4"><X className="h-4 w-4" /></button>
                            </div>
                          </div>
                        )}
                        {/* Quick Reply Button */}
                        {btn.type === "QUICK_REPLY" && (
                          <div>
                            <p className="text-sm text-muted-foreground font-medium mb-2">Respuesta preconfigurada</p>
                            <div className="flex items-center gap-2">
                              <div className="flex-1">
                                <label className="text-[10px] text-muted-foreground mb-0.5 block">Texto del botón</label>
                                <div className="relative">
                                  <input type="text" value={btn.text} onChange={(e) => handleUpdateButton(i, "text", e.target.value)} placeholder="Texto de respuesta" maxLength={25} className="w-full px-3.5 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
                                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">{btn.text.length}/25</span>
                                </div>
                              </div>
                              <button onClick={() => handleRemoveButton(i)} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500 mt-4"><X className="h-4 w-4" /></button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {buttons.length < 10 && <AddButtonDropdown onAdd={handleAddButton} />}
                </div>
              </motion.div>
            )}

            {/* Step 3 */}
            {step === 3 && (
              <motion.div key="step3" {...stepAnim} className="space-y-6">
                <StepIntro icon={Rocket} title="Revisa y envía">
                  Último vistazo. Al enviarla, Meta la revisa y verás el resultado en tu lista de plantillas.
                </StepIntro>
                <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                  <h4 className="mb-3 flex items-center gap-3 text-base font-extrabold text-foreground tracking-tight"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><ListChecks className="h-4 w-4" /></span> Resumen</h4>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
                    <div><p className="text-sm text-muted-foreground">Nombre</p><p className="font-mono font-medium text-foreground">{name}</p></div>
                    <div><p className="text-sm text-muted-foreground">Categoría</p><span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${categoryInfo(category).tile}`}>{categoryInfo(category).label}</span></div>
                    <div><p className="text-sm text-muted-foreground">Idioma</p><p className="font-medium text-foreground">{LANGUAGES.find(l => l.code === language)?.label}</p></div>
                    <div><p className="text-sm text-muted-foreground">Botones</p><p className="font-medium text-foreground">{buttons.length}</p></div>
                  </div>
                </div>
                <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                  <h4 className="mb-3 flex items-center gap-3 text-base font-extrabold text-foreground tracking-tight"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400"><CheckCircle2 className="h-4 w-4" /></span> Lista de verificación</h4>
                  <Checklist items={reviewChecks} />
                </div>
                <div>
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Qué pasa después</h4>
                  <NextSteps />
                </div>
                <InfoBanner icon={AlertTriangle} tone="warn" title="Motivos comunes de rechazo">
                  <ul className="list-disc space-y-0.5 pl-4">
                    {REJECTION_TIPS.map((t) => <li key={t}>{t}</li>)}
                  </ul>
                </InfoBanner>
                {error && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/25 dark:bg-red-500/10"><p className="text-xs text-red-700 dark:text-red-300">{error}</p></div>}
              </motion.div>
            )}
          </div>
        </div>
        {/* Right panel: proceso (paso 1) y vista previa (pasos 2 y 3) */}
        <div className="w-[320px] border-l border-border bg-muted p-5 shrink-0 hidden lg:flex flex-col overflow-y-auto">
          {step === 1 ? (
            <ProcessTimeline />
          ) : (
            <>
              <h4 className="text-xs font-semibold text-muted-foreground uppercase mb-3">Vista previa</h4>
              <TemplatePreview headerType={headerType} headerText={headerText} bodyText={bodyText} footerText={footerText} buttons={buttons} bodyExamples={bodyExamples} headerExample={headerExample} headerMediaPreview={headerMediaPreview} />
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Así lo verá tu cliente. Las variables muestran tus ejemplos.</p>
            </>
          )}
        </div>
      </div>
      {/* Footer */}
      <div className="border-t border-border px-6 py-3 flex items-center justify-between shrink-0">
        <button onClick={onClose} className="px-4 py-2 rounded-full border border-border text-sm text-foreground hover:bg-muted font-semibold">Descartar</button>
        <div className="flex items-center gap-3">
          {nextHint && (
            <motion.p key={nextHint} className="hidden items-center gap-1.5 text-xs text-muted-foreground md:flex" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}>
              <Info className="h-3.5 w-3.5" /> {nextHint}
            </motion.p>
          )}
          {step > 1 && <button onClick={() => setStep(step - 1)} className="px-4 py-2 rounded-full border border-border text-sm text-foreground hover:bg-muted font-semibold">Anterior</button>}
          {step < 3 ? (
            <button onClick={() => setStep(step + 1)} disabled={step === 1 ? !canGoStep2 : !canGoStep3} className="flex items-center gap-1.5 px-5 py-2 rounded-full text-sm disabled:opacity-50 bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">Siguiente <ArrowRight className="h-3.5 w-3.5" /></button>
          ) : (
            <button onClick={handleCreate} disabled={saving} className="px-5 py-2 rounded-full bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50 flex items-center gap-1.5">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Enviar para revisión
            </button>
          )}
        </div>
      </div>
    </motion.div>
    </MotionConfig>
  );
}


// === DELETE CONFIRM MODAL ===
function DeleteTemplateModal({ template, inboxId, onClose, onDeleted }: { template: Template; inboxId: string; onClose: () => void; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const handleDelete = async () => {
    setDeleting(true); setError("");
    try {
      await api.delete(`/chats/whatsapp/templates/${encodeURIComponent(template.name)}`, { params: { inboxId } });
      onDeleted();
    } catch (err: any) { setError(err.response?.data?.message || "Error al eliminar"); } finally { setDeleting(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 backdrop-blur-sm">
      <div className="bg-card rounded-3xl shadow-2xl w-full max-w-md p-6 mx-4 border border-border">
        <div className="flex items-center gap-2 mb-3">
          <AlertTriangle className="h-5 w-5 text-red-500" />
          <h2 className="text-lg font-extrabold text-foreground tracking-tight">Eliminar plantilla</h2>
        </div>
        <p className="text-sm text-muted-foreground mb-4">¿Eliminar <strong>{template.name}</strong> ({template.language})? Se eliminarán todas las versiones en todos los idiomas.</p>
        {error && <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 px-3 py-2 rounded-lg mb-3">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-full border border-border text-sm text-muted-foreground hover:bg-muted">Cancelar</button>
          <button onClick={handleDelete} disabled={deleting} className="px-4 py-2 rounded-full bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50 flex items-center gap-1.5">
            {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />} Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}


// === TEMPLATE DETAIL PANEL ===
function TemplateDetail({ template, onClose }: { template: Template; onClose: () => void }) {
  const body = template.components.find((c) => c.type === "BODY");
  const header = template.components.find((c) => c.type === "HEADER");
  const footer = template.components.find((c) => c.type === "FOOTER");
  const btns = template.components.find((c) => c.type === "BUTTONS");
  const statusCfg = STATUS_CONFIG[template.status] || STATUS_CONFIG.APPROVED;
  const StatusIcon = statusCfg.icon;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/60 backdrop-blur-sm">
      <div className="bg-card rounded-3xl shadow-2xl w-full max-w-lg max-h-[80vh] overflow-hidden flex flex-col mx-4 border border-border">
        <div className="px-5 py-4 border-b border-border flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-extrabold text-foreground tracking-tight">{template.name}</h3>
            <div className="flex items-center gap-2 mt-1">
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${CATEGORY_COLORS[template.category] || "bg-muted text-muted-foreground"}`}>{template.category}</span>
              <span className="text-[10px] text-muted-foreground">{template.language}</span>
              <span className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${statusCfg.color}`}><StatusIcon className="h-2.5 w-2.5" /> {statusCfg.label}</span>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-full hover:bg-muted"><X className="h-4 w-4 text-muted-foreground" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-6 py-6">
          <TemplatePreview headerType={header?.format?.toLowerCase() || (header?.text ? "text" : "none")} headerText={header?.text || ""} bodyText={body?.text || ""} footerText={footer?.text || ""} buttons={btns?.buttons || []} />
          <div className="mt-4 space-y-2">
            {template.quality_score?.score && <div className="flex justify-between text-xs"><span className="text-muted-foreground">Calidad</span><span className="font-medium">{template.quality_score.score}</span></div>}
            {template.rejected_reason && <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25"><p className="text-xs text-red-700 dark:text-red-300"><strong>Rechazo:</strong> {template.rejected_reason}</p></div>}
            <div className="flex justify-between text-xs"><span className="text-muted-foreground">ID</span><span className="font-mono text-foreground">{template.id}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}


// === MAIN COMPONENT ===
export function WhatsAppTemplatesManager({ inboxId }: { inboxId: string }) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Template | null>(null);
  const [detailTarget, setDetailTarget] = useState<Template | null>(null);

  const fetchTemplates = () => {
    setLoading(true);
    api.get<Template[]>("/chats/whatsapp/templates", { params: { inboxId } })
      .then(({ data }) => setTemplates(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(() => { fetchTemplates(); }, [inboxId]);

  const filtered = useMemo(() => {
    return templates.filter((t) => {
      if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false;
      if (filterCategory !== "all" && t.category !== filterCategory) return false;
      if (filterStatus !== "all" && t.status !== filterStatus) return false;
      return true;
    });
  }, [templates, search, filterCategory, filterStatus]);

  const uniqueStatuses = [...new Set(templates.map((t) => t.status))];

  if (loading) return <div className="flex-1 flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Toolbar */}
      <div className="px-5 py-3 border-b border-border flex items-center gap-3 shrink-0 flex-wrap">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar..." className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/15 bg-background focus:border-brand-500" />
        </div>
        <CustomSelect value={filterCategory} onChange={setFilterCategory} options={[{ value: "all", label: "Categoría" }, { value: "MARKETING", label: "Marketing" }, { value: "UTILITY", label: "Utilidad" }, { value: "AUTHENTICATION", label: "Autenticación" }]} placeholder="Categoría" compact />
        <CustomSelect value={filterStatus} onChange={setFilterStatus} options={[{ value: "all", label: "Estado" }, ...uniqueStatuses.map(s => ({ value: s, label: STATUS_CONFIG[s]?.label || s }))]} placeholder="Estado" compact />
        <div className="ml-auto">
          <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm bg-accent-400 text-brand-900 font-bold hover:bg-accent-300 shadow-md shadow-accent-500/25">
            <Plus className="h-3.5 w-3.5" /> Crear plantilla
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16">
            <svg className="h-8 w-8 text-muted-foreground mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" /></svg>
            <p className="text-sm text-muted-foreground">{search || filterCategory !== "all" || filterStatus !== "all" ? "Sin resultados" : "No hay plantillas"}</p>
          </div>
        ) : (
          <table className="w-full text-left">
            <thead className="bg-muted border-b border-border sticky top-0">
              <tr>
                <th className="px-5 py-2.5 text-[11px] font-semibold text-muted-foreground uppercase">Nombre</th>
                <th className="px-3 py-2.5 text-[11px] font-semibold text-muted-foreground uppercase">Categoría</th>
                <th className="px-3 py-2.5 text-[11px] font-semibold text-muted-foreground uppercase">Idioma</th>
                <th className="px-3 py-2.5 text-[11px] font-semibold text-muted-foreground uppercase">Estado</th>
                <th className="px-3 py-2.5 text-[11px] font-semibold text-muted-foreground uppercase">Calidad</th>
                <th className="px-3 py-2.5 w-16"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.map((tpl) => {
                const body = tpl.components.find((c) => c.type === "BODY");
                const statusCfg = STATUS_CONFIG[tpl.status] || STATUS_CONFIG.APPROVED;
                const StatusIcon = statusCfg.icon;
                const qs = tpl.quality_score?.score;
                const qColor = qs === "GREEN" ? "text-green-600" : qs === "YELLOW" ? "text-yellow-600" : qs === "RED" ? "text-red-600" : "text-muted-foreground";
                return (
                  <tr key={tpl.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => setDetailTarget(tpl)}>
                    <td className="px-5 py-3">
                      <p className="text-sm font-medium text-foreground">{tpl.name}</p>
                      {body?.text && <p className="text-sm text-muted-foreground mt-0.5 truncate max-w-[280px]">{body.text.substring(0, 60)}{body.text.length > 60 ? "..." : ""}</p>}
                    </td>
                    <td className="px-3 py-3"><span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${CATEGORY_COLORS[tpl.category] || "bg-muted text-muted-foreground"}`}>{tpl.category}</span></td>
                    <td className="px-3 py-3 text-xs text-muted-foreground">{tpl.language}</td>
                    <td className="px-3 py-3"><span className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${statusCfg.color}`}><StatusIcon className="h-2.5 w-2.5" /> {statusCfg.label}</span></td>
                    <td className="px-3 py-3"><span className={`text-xs font-medium ${qColor}`}>{qs ? "●" : "—"}</span></td>
                    <td className="px-3 py-3"><button onClick={(e) => { e.stopPropagation(); setDeleteTarget(tpl); }} className="p-1 rounded-full hover:bg-red-50 dark:hover:bg-red-500/10 text-muted-foreground hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-2 border-t border-border shrink-0">
        <p className="text-sm text-muted-foreground">Se muestran {filtered.length} plantillas (Total: {templates.length} de 250)</p>
      </div>

      {/* Modals */}
      {showCreate && <CreateTemplateModal inboxId={inboxId} onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); fetchTemplates(); }} />}
      {deleteTarget && <DeleteTemplateModal template={deleteTarget} inboxId={inboxId} onClose={() => setDeleteTarget(null)} onDeleted={() => { setDeleteTarget(null); fetchTemplates(); }} />}
      {detailTarget && <TemplateDetail template={detailTarget} onClose={() => setDetailTarget(null)} />}
    </div>
  );
}
