import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { NumberField } from "@/components/ui/number-field";
import { CONTACT_COUNTRY_CODES } from "@/lib/phoneCountries";
import { cn } from "@/lib/utils";

interface PhoneFieldProps {
  /** Indicativo con signo más ("+57"). Vacío = sin elegir. */
  countryCode: string;
  /** Número nacional, solo dígitos. */
  phone: string;
  onChange: (value: { countryCode: string; phone: string }) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  id?: string;
  className?: string;
}

/**
 * Teléfono con indicativo: un selector de país y el número. El indicativo es obligatorio cuando hay
 * número, así que se marca en rojo si falta. El número solo acepta dígitos.
 */
export function PhoneField({
  countryCode,
  phone,
  onChange,
  disabled,
  required,
  placeholder = "300 123 4567",
  id,
  className,
}: PhoneFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) return CONTACT_COUNTRY_CODES;
    return CONTACT_COUNTRY_CODES.filter((c) => c.name.toLowerCase().includes(q) || c.code.slice(1).startsWith(q));
  }, [query]);

  // Un indicativo guardado que no está en la lista se muestra igual.
  const known = CONTACT_COUNTRY_CODES.find((c) => c.code === countryCode);
  const missing = !!phone && !countryCode;
  const numeric = phone ? Number(phone) : null;

  return (
    <div className={cn("flex gap-2", className)}>
      <div className="relative shrink-0" ref={ref}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-label="Indicativo del país"
          aria-invalid={missing || undefined}
          title={known?.name}
          className={cn(
            "flex h-11 min-w-[5.5rem] items-center justify-between gap-1.5 rounded-xl border bg-background px-3 text-sm text-foreground transition-all disabled:opacity-60",
            missing ? "border-red-400 ring-4 ring-red-500/10" : open ? "border-brand-500 ring-4 ring-brand-500/15" : "border-border hover:border-brand-300",
          )}
        >
          <span className={countryCode ? "font-semibold" : "text-muted-foreground"}>{countryCode || "+ País"}</span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="absolute left-0 top-full z-50 mt-1.5 w-64 overflow-hidden rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl">
            <div className="relative mb-1.5">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar país o indicativo"
                className="h-9 w-full rounded-xl border border-border bg-background pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div className="max-h-56 overflow-auto">
              {options.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</p>}
              {options.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => {
                    onChange({ countryCode: c.code, phone });
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors",
                    c.code === countryCode ? "bg-brand-50 font-medium text-brand-700 dark:bg-brand-700 dark:text-brand-100" : "text-foreground hover:bg-muted",
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="ml-2 shrink-0 text-muted-foreground">{c.code}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <NumberField
          id={id}
          decimals={0}
          min={0}
          value={numeric != null && !Number.isNaN(numeric) ? numeric : null}
          onChange={(n) => onChange({ countryCode, phone: n == null ? "" : String(n) })}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          aria-label="Número de teléfono"
          className="h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground transition-all hover:border-brand-300 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
        />
      </div>
    </div>
  );
}
