# Campos numéricos

Nunca usar `<input type="number">`. Siempre usar el componente `NumberField` de `@/components/ui/number-field.tsx`: es un input de texto normal con `inputMode` numérico, que solo acepta números, no muestra flechas del navegador y selecciona todo el contenido al enfocarlo.

## Uso básico

```tsx
import { NumberField } from "@/components/ui/number-field";

// null = campo vacío mientras la persona escribe
const [days, setDays] = useState<number | null>(7);

<NumberField id="days" decimals={0} min={0} max={60} value={days} onChange={setDays} />
```

Para valores que se guardan como texto (campos personalizados, filtros, formularios), usar `NumberTextField` del mismo archivo: recibe y devuelve un `string` ("" = vacío).

```tsx
<NumberTextField value={filter.value} onChange={(v) => updateFilter(filter.id, { value: v })} />
```

## Props

| Prop | Tipo | Default | Descripción |
|------|------|---------|-------------|
| value | number \| null | — | Valor actual (null = vacío) |
| onChange | (value: number \| null) => void | — | Cada cambio, ya convertido a número |
| onCommit | (value: number \| null) => void | — | Al salir del campo o con Enter, con min/max aplicados |
| min / max | number | — | Límites que se aplican al confirmar |
| decimals | number | 2 | Decimales permitidos (0 = enteros) |
| onKeyDown | (e) => void | — | Teclas propias (Enter además confirma el valor) |
| id, aria-label, placeholder, className, disabled, autoFocus, required | — | — | Igual que en un input |
