import type { MappingConfig, TargetField } from "@/types";

/**
 * Ayudas del asistente de importación: sugerencia de mapeo para contactos, plantilla de ejemplo,
 * detección de problemas comunes del archivo y textos que explican cada error y cada fase.
 */

const plain = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Nombres habituales de columnas → campo de contacto. */
const CONTACT_ALIASES: Record<string, string> = {
  nombre: "firstName",
  nombres: "firstName",
  "primer nombre": "firstName",
  "first name": "firstName",
  firstname: "firstName",
  name: "firstName",
  apellido: "lastName",
  apellidos: "lastName",
  "last name": "lastName",
  lastname: "lastName",
  "nombre completo": "fullName",
  "full name": "fullName",
  fullname: "fullName",
  "nombre y apellido": "fullName",
  "tipo de documento": "documentType",
  "tipo documento": "documentType",
  documento: "documentNumber",
  cedula: "documentNumber",
  "numero de documento": "documentNumber",
  "numero documento": "documentNumber",
  identificacion: "documentNumber",
  telefono: "phone",
  "telefono movil": "phone",
  celular: "phone",
  movil: "phone",
  whatsapp: "phone",
  "numero de telefono": "phone",
  "numero de celular": "phone",
  phone: "phone",
  mobile: "phone",
  indicativo: "countryCode",
  "codigo de pais": "countryCode",
  "codigo pais": "countryCode",
  prefijo: "countryCode",
  "country code": "countryCode",
  email: "email",
  "e mail": "email",
  correo: "email",
  "correo electronico": "email",
  mail: "email",
  genero: "gender",
  sexo: "gender",
  gender: "gender",
  "fecha de nacimiento": "birthDate",
  nacimiento: "birthDate",
  cumpleanos: "birthDate",
  birthday: "birthDate",
  ciudad: "city",
  municipio: "city",
  city: "city",
  departamento: "region",
  estado: "status",
  region: "region",
  provincia: "region",
  fuente: "source",
  origen: "source",
  source: "source",
  canal: "channelSource",
  puntaje: "score",
  score: "score",
  etiquetas: "tags",
  tags: "tags",
  empresa: "company",
  compania: "company",
  company: "company",
  cargo: "jobTitle",
  puesto: "jobTitle",
  "job title": "jobTitle",
  "sitio web": "website",
  web: "website",
  website: "website",
  idioma: "language",
};

/**
 * Sugiere a qué campo de contacto corresponde cada columna, por su nombre (sin acentos ni
 * mayúsculas): primero por nombres habituales y luego por la etiqueta o la clave del campo
 * (así también se sugieren los campos personalizados). Cada columna se asigna una sola vez.
 */
export function suggestContactMapping(headers: string[], targetFields: TargetField[]): MappingConfig {
  const byKey = new Map(targetFields.map((f) => [f.field, f]));
  const byLabel = new Map<string, TargetField>();
  for (const f of targetFields) {
    byLabel.set(plain(f.label), f);
    byLabel.set(plain(f.field), f);
  }
  const out: MappingConfig = {};
  for (const header of headers) {
    const key = plain(header);
    const alias = CONTACT_ALIASES[key];
    const target = (alias && byKey.get(alias)) || byLabel.get(key);
    if (!target) continue;
    const current = out[target.field] ?? [];
    if (current.length === 0 || target.allowMultiple) out[target.field] = [...current, header];
  }
  return out;
}

export const CONTACT_TEMPLATE_CSV =
  "\uFEFF" +
  [
    "Nombre,Apellido,Email,Indicativo,Teléfono,Ciudad,Empresa,Cargo,Etiquetas",
    "Laura,Gómez,laura.gomez@gmail.com,+57,300 123 4567,Medellín,Sonido Paisa,Productora,vip;festival",
    "Carlos,Pérez,carlos@empresa.com,+52,55 1234 5678,Ciudad de México,,,",
    "Ana,Rodríguez,,+57,315 987 6543,Bogotá,,,prensa",
  ].join("\r\n");

export function downloadCsv(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Problemas comunes que se ven en la vista previa del archivo. */
export interface FileIssue {
  kind: "encoding" | "empty-header" | "empty-column" | "duplicate-header";
  message: string;
  hint: string;
}

const BROKEN_TEXT = /Ã[\u0080-\u00bf]|Ã|Â|�|_x00[0-9a-f]{2}_/i;

export function detectFileIssues(headers: string[], preview: Record<string, string>[]): FileIssue[] {
  const issues: FileIssue[] = [];
  const sample = [...headers, ...preview.flatMap((r) => Object.values(r))].slice(0, 2000);
  if (sample.some((v) => typeof v === "string" && BROKEN_TEXT.test(v))) {
    issues.push({
      kind: "encoding",
      message: "Algunas tildes o eñes se ven mal (por ejemplo «Ã³» en vez de «ó»).",
      hint: "Abre el archivo en Excel y guárdalo como «CSV UTF-8 (delimitado por comas)», o súbelo como .xlsx. Si lo importas así, los nombres quedarán con esos caracteres.",
    });
  }
  const blank = headers.filter((h) => !h || /^(column|columna|__empty|unnamed)[\s_-]*\d*$/i.test(h.trim()));
  if (blank.length) {
    issues.push({
      kind: "empty-header",
      message: `${blank.length === 1 ? "Una columna no tiene" : `${blank.length} columnas no tienen`} título.`,
      hint: "La primera fila del archivo debe tener el nombre de cada columna (Nombre, Teléfono, Email...). Sin título no sabrás qué contiene al asignar los campos.",
    });
  }
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const h of headers) {
    const k = plain(h);
    if (k && seen.has(k)) dupes.add(h);
    seen.add(k);
  }
  if (dupes.size) {
    issues.push({
      kind: "duplicate-header",
      message: `Hay columnas con el mismo título: ${[...dupes].join(", ")}.`,
      hint: "Cámbiales el nombre en el archivo para distinguirlas (por ejemplo «Teléfono» y «Teléfono 2»).",
    });
  }
  if (preview.length > 0) {
    const empty = headers.filter((h) => h && preview.every((r) => !String(r[h] ?? "").trim()));
    if (empty.length) {
      issues.push({
        kind: "empty-column",
        message: `${empty.length === 1 ? "La columna" : "Las columnas"} ${empty.map((h) => `«${h}»`).join(", ")} ${empty.length === 1 ? "está vacía" : "están vacías"} en las primeras filas.`,
        hint: "No pasa nada: si no las asignas a ningún campo, simplemente no se importan.",
      });
    }
  }
  return issues;
}

/** Columnas del archivo que no quedaron asignadas a ningún campo (no se importan). */
export function unmappedHeaders(headers: string[], mapping: MappingConfig): string[] {
  const used = new Set(Object.values(mapping).flat());
  return headers.filter((h) => !used.has(h));
}

/** Cómo corregir un error de validación, según el campo y el mensaje. */
export function errorHint(field: string, message: string): string {
  const m = message.toLowerCase();
  if (m.includes("indicativo")) return "El indicativo es obligatorio: asigna tu columna de indicativo o elige el país en el paso «Asignar campos». Si la fila trae un indicativo, revisa que sea válido (ej. +57).";
  if (field === "email" || m.includes("email")) {
    if (m.includes("requiere")) return "Cada contacto necesita al menos un teléfono o un email. Completa uno de los dos en el archivo.";
    return "Revisa que tenga @ y un dominio (ej. nombre@empresa.com), sin espacios.";
  }
  if (field === "phone" || m.includes("tel")) {
    if (m.includes("requiere")) return "Cada contacto necesita al menos un teléfono o un email. Completa uno de los dos en el archivo.";
    return "Deja solo números (puede llevar + al inicio). Quita letras, puntos o notas como «ext.».";
  }
  if (m.includes("fecha")) return "Usa un formato de fecha como 31/12/1990 o 1990-12-31.";
  if (m.includes("número") || m.includes("numero")) return "El valor debe ser un número, sin letras ni símbolos.";
  return "Corrige el valor en el archivo y vuelve a subirlo, o sigue: esta fila no se importará.";
}

/** Fases del proceso en el servidor, en palabras de la persona. */
export const PHASE_LABELS: Record<string, string> = {
  parsing: "Leyendo el archivo",
  transforming: "Preparando los datos",
  validating: "Revisando cada fila",
  deduplicating: "Buscando duplicados",
  loading: "Guardando los registros",
};

export const PHASE_ORDER = ["parsing", "transforming", "validating", "deduplicating", "loading"];

/** Estrategias para duplicados, con un ejemplo concreto. */
export const STRATEGIES = [
  {
    value: "merge_non_empty",
    label: "Completar los campos vacíos",
    desc: "Solo llena lo que falta; lo que ya tienes no se toca.",
    example: "Si el contacto no tenía ciudad y el archivo trae «Cali», se agrega. Su nombre actual se mantiene.",
    recommended: true,
  },
  {
    value: "overwrite",
    label: "Reemplazar con lo del archivo",
    desc: "Lo que traiga el archivo reemplaza lo que hay.",
    example: "Si el contacto tenía «Laura G.» y el archivo dice «Laura Gómez», queda «Laura Gómez».",
  },
  {
    value: "overwrite_selected",
    label: "Reemplazar solo algunos campos",
    desc: "Tú eliges qué campos se actualizan.",
    example: "Útil para actualizar solo el estado o la ciudad sin tocar el resto.",
  },
  {
    value: "keep_existing",
    label: "No tocar los existentes",
    desc: "Los que ya existen no se tocan; solo se crean los nuevos. Los omitidos quedan en la lista descargable.",
    example: "Si el contacto ya existe, se deja igual y esa fila se omite.",
  },
  {
    value: "append_tags",
    label: "Sumar etiquetas y completar vacíos",
    desc: "Agrega las etiquetas del archivo a las que ya tiene y llena lo que falta.",
    example: "Si tenía «vip» y el archivo trae «festival», queda con «vip» y «festival».",
  },
] as const;
