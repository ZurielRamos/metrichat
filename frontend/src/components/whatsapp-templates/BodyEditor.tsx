import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { AlertTriangle, Bold, Code, Italic, ListOrdered, Plus, Smile, Strikethrough, XCircle } from "lucide-react";
import { renumberVariables, variablesBefore, type Analysis } from "./rules";

/**
 * Editor del cuerpo de la plantilla: la barra de formato y los emojis funcionan
 * sobre el texto seleccionado, las variables se insertan donde está el cursor
 * (y se renumeran solas) y los errores de Meta se ven mientras escribes.
 */

interface Props {
  value: string;
  onChange: (value: string, meta?: { insertedVarIndex?: number }) => void;
  analysis: Analysis;
  maxLength?: number;
  placeholder?: string;
}

const EMOJI_GROUPS: Array<{ label: string; icon: string; items: string[] }> = [
  { label: "Caritas", icon: "😀", items: ["😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤩", "🥳", "🤗", "🤔", "😴", "😢", "😭", "😡", "😱", "🙏"] },
  { label: "Gestos", icon: "👍", items: ["👍", "👎", "👏", "🙌", "👋", "🤝", "💪", "✌️", "🤞", "👌", "👉", "👈", "👆", "👇", "☝️", "✋", "🫶", "🙋", "🤷", "💁"] },
  { label: "Objetos", icon: "🎁", items: ["🎁", "🎉", "🎊", "🛍️", "🛒", "📦", "🚚", "💳", "💰", "🏷️", "📱", "💻", "📞", "📧", "📅", "⏰", "🔔", "📍", "🏠", "🔑", "📄", "📎", "✏️", "🔒"] },
  { label: "Símbolos", icon: "✅", items: ["✅", "❌", "⚠️", "❗", "❓", "⭐", "🌟", "✨", "🔥", "💯", "❤️", "💚", "💙", "🔴", "🟢", "🔵", "➡️", "⬅️", "➕", "➖", "✔️", "ℹ️", "🆕", "🆓"] },
];

export function BodyEditor({ value, onChange, analysis, maxLength = 1024, placeholder }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const emojiBtnRef = useRef<HTMLButtonElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTab, setEmojiTab] = useState(0);
  const [emojiPos, setEmojiPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const pendingSel = useRef<[number, number] | null>(null);

  // Tras un cambio programático, devuelve el cursor/selección donde corresponde.
  useEffect(() => {
    if (!pendingSel.current || !ref.current) return;
    const [s, e] = pendingSel.current;
    pendingSel.current = null;
    ref.current.focus();
    ref.current.setSelectionRange(s, e);
  }, [value]);

  const selection = (): [number, number] => {
    const ta = ref.current;
    return ta ? [ta.selectionStart, ta.selectionEnd] : [value.length, value.length];
  };

  const apply = (next: string, sel: [number, number], meta?: { insertedVarIndex?: number }) => {
    if (next.length > maxLength) return;
    pendingSel.current = sel;
    onChange(next, meta);
  };

  /** Envuelve la selección con el marcador (o lo quita si ya estaba). */
  const wrap = (marker: string) => {
    const [s0, e0] = selection();
    const m = marker.length;
    if (s0 === e0) {
      // Sin selección: inserta el par de marcadores y deja el cursor en medio.
      apply(value.slice(0, s0) + marker + marker + value.slice(e0), [s0 + m, s0 + m]);
      return;
    }
    // Los marcadores deben ir pegados a texto: se dejan fuera los espacios de los extremos.
    let s = s0;
    let e = e0;
    while (s < e && /\s/.test(value[s])) s++;
    while (e > s && /\s/.test(value[e - 1])) e--;
    if (s === e) return;
    const wrapped = value.slice(s - m, s) === marker && value.slice(e, e + m) === marker;
    if (wrapped) {
      apply(value.slice(0, s - m) + value.slice(s, e) + value.slice(e + m), [s - m, e - m]);
    } else {
      apply(value.slice(0, s) + marker + value.slice(s, e) + marker + value.slice(e), [s + m, e + m]);
    }
  };

  const insertAtCursor = (text: string) => {
    const [s, e] = selection();
    apply(value.slice(0, s) + text + value.slice(e), [s + text.length, s + text.length]);
  };

  /** Inserta la siguiente variable en el cursor y renumera todas por orden de aparición. */
  const insertVariable = () => {
    const [s, e] = selection();
    const idx = variablesBefore(value, s);
    const raw = value.slice(0, s) + "{{0}}" + value.slice(e);
    const renumbered = renumberVariables(raw);
    // Posición del cursor justo después de la variable insertada.
    const before = renumberVariables(raw.slice(0, s + 5));
    apply(renumbered, [before.length, before.length], { insertedVarIndex: idx });
  };

  const fixNumbering = () => onChange(renumberVariables(value));

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const k = e.key.toLowerCase();
    if (k === "b") { e.preventDefault(); wrap("*"); }
    else if (k === "i") { e.preventDefault(); wrap("_"); }
  };

  const toggleEmoji = () => {
    if (emojiOpen) { setEmojiOpen(false); return; }
    const r = emojiBtnRef.current?.getBoundingClientRect();
    if (r) {
      const H = 280;
      const up = window.innerHeight - r.bottom < H + 12 && r.top > H;
      setEmojiPos({ left: Math.min(r.left, window.innerWidth - 300), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
    }
    setEmojiOpen(true);
  };

  useEffect(() => {
    if (!emojiOpen) return;
    const close = (ev: Event) => {
      const t = ev.target as Node;
      if (emojiBtnRef.current?.contains(t) || document.getElementById("tpl-emoji-pop")?.contains(t)) return;
      setEmojiOpen(false);
    };
    const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") setEmojiOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", close, true); };
  }, [emojiOpen]);

  const tools = useMemo(() => [
    { key: "b", icon: Bold, title: "Negrita (Ctrl/⌘ + B)  →  *texto*", run: () => wrap("*") },
    { key: "i", icon: Italic, title: "Cursiva (Ctrl/⌘ + I)  →  _texto_", run: () => wrap("_") },
    { key: "s", icon: Strikethrough, title: "Tachado  →  ~texto~", run: () => wrap("~") },
    { key: "m", icon: Code, title: "Monoespaciado  →  ```texto```", run: () => wrap("```") },
  ], [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasIssues = analysis.errors.length > 0 || analysis.warnings.length > 0;

  return (
    <div>
      <div className={`overflow-hidden rounded-lg border bg-background transition-colors focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-200 ${analysis.errors.length ? "border-red-300" : "border-border"}`}>
        {/* Barra de formato */}
        <div className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted px-2 py-1.5">
          {tools.map(({ key, icon: Icon, title, run }) => (
            <button key={key} type="button" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={run} className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-card hover:text-foreground">
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-border" />
          <button ref={emojiBtnRef} type="button" title="Insertar emoji" aria-label="Insertar emoji" aria-expanded={emojiOpen} onMouseDown={(e) => e.preventDefault()} onClick={toggleEmoji} className={`rounded-md p-1.5 transition-colors hover:bg-card hover:text-foreground ${emojiOpen ? "bg-card text-foreground" : "text-muted-foreground"}`}>
            <Smile className="h-3.5 w-3.5" />
          </button>
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={insertVariable} className="ml-auto flex items-center gap-1 rounded-md bg-brand-800 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-brand-700">
            <Plus className="h-3 w-3" /> Agregar variable
          </button>
        </div>
        <div className="relative">
          <textarea
            ref={ref}
            value={value}
            onChange={(e) => onChange(e.target.value.slice(0, maxLength))}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            rows={6}
            maxLength={maxLength}
            aria-invalid={analysis.errors.length > 0}
            className="block w-full resize-y bg-transparent px-3 py-2.5 pb-6 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <span className="pointer-events-none absolute bottom-1.5 right-3 text-[10px] text-muted-foreground">{value.length}/{maxLength}</span>
        </div>
      </div>
      <p className="mt-1.5 text-[10px] text-muted-foreground">
        Selecciona texto y usa la barra para darle formato: <span className="font-mono">*negrita*</span> <span className="font-mono">_cursiva_</span> <span className="font-mono">~tachado~</span> <span className="font-mono">```mono```</span>
      </p>

      {hasIssues && (
        <motion.ul initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-2 space-y-1.5" aria-live="polite">
          {analysis.errors.map((it) => (
            <li key={it.message} className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="flex-1">{it.message}</span>
              {it.fix === "renumber" && (
                <button type="button" onClick={fixNumbering} className="flex shrink-0 items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-red-700">
                  <ListOrdered className="h-3 w-3" /> Renumerar
                </button>
              )}
            </li>
          ))}
          {analysis.warnings.map((it) => (
            <li key={it.message} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{it.message}</span>
            </li>
          ))}
        </motion.ul>
      )}

      {emojiOpen && emojiPos && createPortal(
        <motion.div
          id="tpl-emoji-pop"
          className="fixed z-[70] w-[288px] overflow-hidden rounded-2xl border border-border bg-card shadow-xl"
          style={{ left: emojiPos.left, top: emojiPos.top, bottom: emojiPos.bottom }}
          initial={{ opacity: 0, y: emojiPos.bottom !== undefined ? 6 : -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex border-b border-border">
            {EMOJI_GROUPS.map((g, i) => (
              <button key={g.label} type="button" title={g.label} onClick={() => setEmojiTab(i)} className={`flex-1 py-2 text-base transition-colors ${emojiTab === i ? "bg-brand-50 dark:bg-brand-500/15" : "hover:bg-muted"}`}>{g.icon}</button>
            ))}
          </div>
          <p className="px-3 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{EMOJI_GROUPS[emojiTab].label}</p>
          <div className="grid max-h-[200px] grid-cols-8 gap-0.5 overflow-y-auto p-2">
            {EMOJI_GROUPS[emojiTab].items.map((em) => (
              <button key={em} type="button" onClick={() => { insertAtCursor(em); setEmojiOpen(false); }} className="flex h-8 w-8 items-center justify-center rounded-md text-lg transition-colors hover:bg-muted">{em}</button>
            ))}
          </div>
        </motion.div>,
        document.body,
      )}
    </div>
  );
}
