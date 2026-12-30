import { useEffect, useRef } from 'react';

const LENGTH = 6;

/**
 * Campo de código de 6 dígitos: una casilla por número, avance automático, borrado hacia atrás
 * y pegado del código completo. El valor es un texto de hasta 6 dígitos.
 */
export function CodeInput({
  value,
  onChange,
  disabled = false,
  invalid = false,
  autoFocus = true,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? '');
  const focusAt = (i: number) => refs.current[Math.min(Math.max(i, 0), LENGTH - 1)]?.focus();

  function setDigit(i: number, raw: string) {
    const clean = raw.replace(/\D/g, '');
    if (!clean) return;
    // Más de un dígito (autocompletado del teléfono o pegado): se reparte desde esta casilla.
    const next = (value.slice(0, i) + clean).slice(0, LENGTH);
    onChange(next);
    focusAt(next.length >= LENGTH ? LENGTH - 1 : next.length);
  }

  function onKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) onChange(value.slice(0, i) + value.slice(i + 1));
      else {
        onChange(value.slice(0, Math.max(0, i - 1)));
        focusAt(i - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusAt(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusAt(i + 1);
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LENGTH);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focusAt(pasted.length >= LENGTH ? LENGTH - 1 : pasted.length);
  }

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="Código de verificación de 6 dígitos">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={onPaste}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={LENGTH}
          disabled={disabled}
          aria-label={`Dígito ${i + 1}`}
          aria-invalid={invalid}
          className={`h-12 w-full min-w-0 rounded-lg border bg-[#f6f7fb] text-center text-lg font-semibold text-gray-900 outline-none transition-all focus:bg-white focus:ring-2 focus:ring-[#454898]/30 focus:border-[#454898] disabled:opacity-50 ${
            invalid ? 'border-red-400' : 'border-gray-200'
          }`}
        />
      ))}
    </div>
  );
}
