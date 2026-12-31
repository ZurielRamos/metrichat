import { NumberField } from "@/components/ui/number-field";
import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Mail, Phone, MapPin, Calendar, Tag, MessageSquare, Camera, StickyNote, Plus, Trash2, User, ArrowRightLeft, UserPlus, Send, Pencil, Clock, ShoppingCart, CalendarCheck, Presentation, Star, FileText, Zap, Workflow, CheckCircle2, Smartphone, Loader2, IdCard, Users, Target, ShieldCheck, History, LayoutList } from "lucide-react";
import { WhatsAppIcon, MessengerIcon, InstagramIcon, FormIcon } from "@/components/ChannelIcons";
import { getClient, getConversationsByRecord, getNotes, deleteNote, getActivities, getInboxes, getContactEvents, createContactEvent, deleteContactEvent, getCustomFields, getFlowSubmissionsByRecord } from "@/services/api";
import type { ClientRecord, ConversationRecord, NoteRecord, ActivityRecord, ContactEventRecord, CustomField, FlowSubmissionRecord } from "@/services/api";
import { FlowSubmissionModal } from "@/components/flow-builder/FlowSubmissionModal";
import { ContactOriginCard } from "@/components/ContactOriginCard";
import { ContactCompanies } from "@/pages/empresas/ContactCompanies";
import { ATTRIBUTION_FIELD_KEYS, ATTRIBUTION_GROUP, isUuid } from "@/lib/attribution-fields";
import { useAuth } from "@/context/AuthContext";
import { AddNoteModal } from "./AddNoteModal";
import { EditRecordModal } from "./EditRecordModal";
import { ConversationPreviewModal } from "./ConversationPreviewModal";
import { ChannelPickerModal } from "./ChannelPickerModal";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ConfirmModal";

const statusColors: Record<string, { bg: string; text: string; label: string }> = {
  lead: { bg: "bg-blue-100 dark:bg-blue-500/15", text: "text-blue-700 dark:text-blue-300", label: "Lead" },
  contactado: { bg: "bg-sky-100 dark:bg-sky-500/15", text: "text-sky-700 dark:text-sky-300", label: "Contactado" },
  interesado: { bg: "bg-indigo-100 dark:bg-indigo-500/15", text: "text-indigo-700 dark:text-indigo-300", label: "Interesado" },
  oportunidad: { bg: "bg-amber-100 dark:bg-amber-500/15", text: "text-amber-700 dark:text-amber-300", label: "Oportunidad" },
  cliente: { bg: "bg-green-100 dark:bg-green-500/15", text: "text-green-700 dark:text-green-300", label: "Cliente" },
  premium: { bg: "bg-purple-100 dark:bg-purple-500/15", text: "text-purple-700 dark:text-purple-300", label: "Premium" },
  fidelizado: { bg: "bg-emerald-100 dark:bg-emerald-500/15", text: "text-emerald-700 dark:text-emerald-300", label: "Fidelizado" },
  inactivo: { bg: "bg-muted", text: "text-muted-foreground", label: "Inactivo" },
  perdido: { bg: "bg-red-100 dark:bg-red-500/15", text: "text-red-700 dark:text-red-300", label: "Perdido" },
  // Legacy support
  active: { bg: "bg-green-100 dark:bg-green-500/15", text: "text-green-700 dark:text-green-300", label: "Activo" },
  inactive: { bg: "bg-muted", text: "text-muted-foreground", label: "Inactivo" },
  blocked: { bg: "bg-red-100 dark:bg-red-500/15", text: "text-red-700 dark:text-red-300", label: "Bloqueado" },
};

const genderLabels: Record<string, string> = {
  male: "Masculino",
  female: "Femenino",
  other: "Otro",
  prefer_not_to_say: "Prefiere no decir",
};

const CHANNEL_ICONS: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; bg: string }> = {
  whatsapp: { icon: WhatsAppIcon, color: "text-green-600", bg: "bg-green-50" },
  messenger: { icon: MessengerIcon, color: "text-blue-600", bg: "bg-blue-50" },
  instagram: { icon: Camera, color: "text-pink-600", bg: "bg-pink-50" },
  sms: { icon: Smartphone, color: "text-sky-600", bg: "bg-sky-50" },
  llamada: { icon: Phone, color: "text-purple-600", bg: "bg-purple-50" },
  email: { icon: Mail, color: "text-orange-600", bg: "bg-orange-50" },
  form: { icon: FormIcon, color: "text-purple-600", bg: "bg-purple-50" },
};

// Claves de campos de sistema (mismo listado que ClientSchema) para detectar
// campos de sistema aunque el flag isSystem no venga marcado.
const SYSTEM_FIELD_KEYS = [
  "firstName", "lastName", "fullName", "documentType", "documentNumber",
  "phone", "countryCode", "email", "gender", "birthDate",
  "city", "region",
  "status", "channelSource", "source", "score",
  "optInWhatsapp", "optInEmail",
  "createdAt", "lastContactAt", "lastActivityAt", "tags",
];

// Orden de grupos conocidos (mismo criterio que ClientSchema).
const GROUP_ORDER = ["identificacion", "contacto", "demografia", "ubicacion", "segmentacion", "consentimiento", "actividad"];

// Etiquetas legibles para los grupos. Si un grupo no está aquí se muestra
// capitalizando su clave.
const GROUP_LABELS: Record<string, string> = {
  identificacion: "Identificación",
  contacto: "Contacto",
  demografia: "Demografía",
  ubicacion: "Ubicación",
  segmentacion: "Segmentación",
  consentimiento: "Consentimiento y etiquetas",
  actividad: "Actividad",
  general: "General",
};

// Campos que no tienen sentido mostrar como fila normal en la ficha.
const HIDDEN_FIELD_KEYS = new Set(["firstName", "lastName", "fullName", "countryCode", "documentType"]);

function groupLabel(key: string): string {
  return GROUP_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

interface FieldGroupView {
  key: string;
  label: string;
  fields: CustomField[];
}

// Esquema por defecto usado si el tenant aún no tiene definiciones de campos
// cargadas. Mantiene la ficha funcional agrupando la información básica.
const DEFAULT_FIELDS: CustomField[] = ([
  { fieldKey: "email", fieldLabel: "Email", fieldType: "text", fieldGroup: "contacto", sortOrder: 0 },
  { fieldKey: "phone", fieldLabel: "Teléfono", fieldType: "text", fieldGroup: "contacto", sortOrder: 1 },
  { fieldKey: "channelSource", fieldLabel: "Canal", fieldType: "text", fieldGroup: "contacto", sortOrder: 2 },
  { fieldKey: "status", fieldLabel: "Estado", fieldType: "select", fieldGroup: "segmentacion", sortOrder: 0 },
  { fieldKey: "score", fieldLabel: "Score", fieldType: "number", fieldGroup: "segmentacion", sortOrder: 1 },
  { fieldKey: "source", fieldLabel: "Fuente", fieldType: "text", fieldGroup: "segmentacion", sortOrder: 2 },
  { fieldKey: "gender", fieldLabel: "Género", fieldType: "select", fieldGroup: "demografia", sortOrder: 0 },
  { fieldKey: "birthDate", fieldLabel: "Fecha de nacimiento", fieldType: "date", fieldGroup: "demografia", sortOrder: 1 },
  { fieldKey: "documentNumber", fieldLabel: "Documento", fieldType: "text", fieldGroup: "identificacion", sortOrder: 0 },
  { fieldKey: "city", fieldLabel: "Ciudad", fieldType: "text", fieldGroup: "ubicacion", sortOrder: 0 },
  { fieldKey: "region", fieldLabel: "Región", fieldType: "text", fieldGroup: "ubicacion", sortOrder: 1 },
  { fieldKey: "optInWhatsapp", fieldLabel: "Opt-in WhatsApp", fieldType: "boolean", fieldGroup: "consentimiento", sortOrder: 0 },
  { fieldKey: "optInEmail", fieldLabel: "Opt-in Email", fieldType: "boolean", fieldGroup: "consentimiento", sortOrder: 1 },
  { fieldKey: "tags", fieldLabel: "Etiquetas", fieldType: "array", fieldGroup: "consentimiento", sortOrder: 2 },
] as Partial<CustomField>[]).map((f, i) => ({
  id: `default-${f.fieldKey}`,
  tenantId: "",
  options: null,
  isRequired: false,
  isSystem: true,
  isUnique: false,
  isNullable: true,
  defaultValue: null,
  validations: null,
  createdAt: "",
  sortOrder: i,
  ...f,
} as CustomField));

/**
 * Agrupa las definiciones de campos por `fieldGroup` (igual que ClientSchema),
 * ordena los grupos con GROUP_ORDER y los campos por `sortOrder`.
 */
function buildFieldGroups(fields: CustomField[]): FieldGroupView[] {
  const grouped: Record<string, CustomField[]> = {};
  for (const f of fields) {
    if (HIDDEN_FIELD_KEYS.has(f.fieldKey)) continue;
    // La atribución se muestra en la tarjeta "Origen"; no se repite como filas de la ficha.
    if (f.fieldGroup === ATTRIBUTION_GROUP || ATTRIBUTION_FIELD_KEYS.includes(f.fieldKey)) continue;
    const g = f.fieldGroup || "general";
    if (!grouped[g]) grouped[g] = [];
    grouped[g].push(f);
  }

  const groupKeys = Object.keys(grouped).sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a);
    const ib = GROUP_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    if (a === "general") return 1;
    if (b === "general") return -1;
    return a.localeCompare(b);
  });

  return groupKeys.map((key) => ({
    key,
    label: groupLabel(key),
    fields: grouped[key].slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
  }));
}

/**
 * Obtiene y formatea el valor de un campo para el contacto. Los campos de
 * sistema se leen desde el propio record; los personalizados desde customData.
 */
function formatFieldValue(field: CustomField, client: ClientRecord, inboxMap: Record<string, string> = {}): string | null {
  const isSystem = field.isSystem || SYSTEM_FIELD_KEYS.includes(field.fieldKey);
  let raw: any;
  if (isSystem) {
    raw = (client as any)[field.fieldKey];
  } else {
    raw = client.customData ? client.customData[field.fieldKey] : undefined;
  }

  if (raw === null || raw === undefined || raw === "") return null;

  // Formatos especiales por clave de sistema.
  switch (field.fieldKey) {
    case "channelSource":
      // Puede ser el UUID de un inbox: mostrar su nombre, nunca el UUID crudo.
      return inboxMap[String(raw)] || (isUuid(String(raw)) ? "Canal eliminado" : String(raw));
    case "gender":
      return genderLabels[raw] || String(raw);
    case "phone":
      return `${client.countryCode || ""} ${raw}`.trim();
    case "documentNumber":
      return `${client.documentType || ""} ${raw}`.trim();
    case "optInWhatsapp":
    case "optInEmail":
      return raw ? "Sí" : "No";
    case "score":
      return Number(raw) > 0 ? String(raw) : null;
    case "lastContactAt":
    case "lastActivityAt":
      return new Date(raw).toLocaleString("es-CO");
  }

  // Formato por tipo de campo.
  switch (field.fieldType) {
    case "boolean":
      return raw ? "Sí" : "No";
    case "date":
      return new Date(raw).toLocaleDateString("es-CO");
    case "array":
      return Array.isArray(raw) ? raw.join(", ") : String(raw);
    default:
      return String(raw);
  }
}

export function ClientDetail() {
  const { slug, id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const currentRole = user?.tenantRoles.find((tr) => tr.tenant.slug === slug);
  const tenantId = currentRole?.tenantId || "";
  const [client, setClient] = useState<ClientRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [flowSubmissions, setFlowSubmissions] = useState<FlowSubmissionRecord[]>([]);
  const [flowSubsLoading, setFlowSubsLoading] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState<FlowSubmissionRecord | null>(null);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null);
  const [previewConversation, setPreviewConversation] = useState<ConversationRecord | null>(null);
  const [showChannelPicker, setShowChannelPicker] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activitiesPage, setActivitiesPage] = useState(1);
  const [activitiesTotal, setActivitiesTotal] = useState(0);
  const [loadingMoreActivities, setLoadingMoreActivities] = useState(false);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [contactEvents, setContactEvents] = useState<ContactEventRecord[]>([]);
  const [contactEventsLoading, setContactEventsLoading] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventForm, setEventForm] = useState({ type: 'purchase', name: '', value: '', currency: 'COP' });
  // id de inbox -> nombre, para resolver channelSource cuando guarda el UUID del inbox
  const [inboxMap, setInboxMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!tenantId) return;
    getInboxes(tenantId)
      .then((list) => setInboxMap(Object.fromEntries(list.map((i) => [i.id, i.name]))))
      .catch(() => setInboxMap({}));
  }, [tenantId]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    getClient(id)
      .then((data) => setClient(data))
      .catch(() => navigate(`/${slug}/clients`))
      .finally(() => setLoading(false));
  }, [id, slug, navigate]);

  useEffect(() => {
    if (!id) return;
    setConversationsLoading(true);
    getConversationsByRecord(id)
      .then((res) => setConversations(res.data))
      .catch(() => setConversations([]))
      .finally(() => setConversationsLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setFlowSubsLoading(true);
    getFlowSubmissionsByRecord(id)
      .then((res) => setFlowSubmissions(res))
      .catch(() => setFlowSubmissions([]))
      .finally(() => setFlowSubsLoading(false));
  }, [id]);

  useEffect(() => {
    if (!tenantId) return;
    getCustomFields(tenantId)
      .then((fields) => setCustomFields(fields))
      .catch(() => setCustomFields([]));
  }, [tenantId]);

  const loadNotes = () => {
    if (!id) return;
    setNotesLoading(true);
    getNotes(id)
      .then((res) => setNotes(res.data))
      .catch(() => setNotes([]))
      .finally(() => setNotesLoading(false));
  };

  useEffect(() => { loadNotes(); }, [id]);

  useEffect(() => {
    if (!id) return;
    setActivitiesLoading(true);
    setActivitiesPage(1);
    getActivities(id, 1, 10).then((res) => {
      setActivities(res.data);
      setActivitiesTotal(res.total);
    }).catch(() => setActivities([])).finally(() => setActivitiesLoading(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setContactEventsLoading(true);
    getContactEvents(id).then((res) => setContactEvents(res.data)).catch(() => setContactEvents([])).finally(() => setContactEventsLoading(false));
  }, [id]);

  const loadMoreActivities = async () => {
    if (!id || loadingMoreActivities || activities.length >= activitiesTotal) return;
    setLoadingMoreActivities(true);
    const nextPage = activitiesPage + 1;
    try {
      const res = await getActivities(id, nextPage, 10);
      setActivities((prev) => [...prev, ...res.data]);
      setActivitiesPage(nextPage);
      setActivitiesTotal(res.total);
    } catch { /* ignore */ }
    setLoadingMoreActivities(false);
  };

  const handleTimelineScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
      loadMoreActivities();
    }
  };

  const handleCreateEvent = async () => {
    if (!id || !tenantId || !eventForm.name) return;
    try {
      await createContactEvent({
        tenantId,
        recordId: id,
        type: eventForm.type,
        name: eventForm.name,
        value: eventForm.value ? parseFloat(eventForm.value) : undefined,
        currency: eventForm.currency,
        actorId: user?.id,
        actorName: user?.name,
      });
      toast.success("Evento registrado");
      setShowEventForm(false);
      setEventForm({ type: 'purchase', name: '', value: '', currency: 'COP' });
      getContactEvents(id).then((res) => setContactEvents(res.data)).catch(() => {});
    } catch {
      toast.error("Error al registrar evento");
    }
  };

  if (!client && !loading) return null;

  const fullName = client ? [client.firstName, client.lastName].filter(Boolean).join(" ") || "Sin nombre" : "";
  const status = statusColors[client?.status || "active"] || statusColors.active;
  const adPlatform = client?.hasAdTracking ? client.adLastPlatform || client.adFirstPlatform : null;
  const phoneLabel = client?.phone ? `${client.countryCode || ""} ${client.phone}`.trim() : null;

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden bg-background pb-12">
      <div className="mx-auto max-w-6xl px-1 pt-4">
        <button
          type="button"
          onClick={() => navigate(`/${slug}/clients`)}
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Volver a contactos
        </button>

        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
          </div>
        ) : client ? (
          <>
            {/* Encabezado del contacto */}
            <section className="relative mt-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 to-brand-900 p-6 text-white shadow-2xl shadow-brand-800/30 sm:p-8">
              <span className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent-400/20 blur-3xl" />
              <span className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-brand-500/30 blur-3xl" />
              <div className="relative flex flex-wrap items-start justify-between gap-6">
                <div className="flex min-w-0 items-center gap-5">
                  <div
                    className={`relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-white/10 text-4xl font-extrabold text-white ring-4 ${client.hasAdTracking ? "ring-accent-400" : "ring-white/15"}`}
                    title={client.hasAdTracking ? "Llegó desde un anuncio" : undefined}
                  >
                    {client.avatarUrl ? (
                      <img src={client.avatarUrl} alt={fullName} className="h-full w-full rounded-full object-cover" />
                    ) : (
                      (client.firstName?.[0] || client.email?.[0] || "?").toUpperCase()
                    )}
                    {adPlatform && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-brand-900 bg-white shadow-sm">
                        <AdPlatformIcon platform={adPlatform} />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-accent-300">Contacto</span>
                    <h1 className="mt-2 truncate text-3xl font-extrabold tracking-tight">{fullName}</h1>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-brand-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-4 w-4 text-accent-400" /> {client.email || "Sin email"}
                      </span>
                      {phoneLabel && (
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="h-4 w-4 text-accent-400" /> {phoneLabel}
                        </span>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${status.bg} ${status.text}`}>{status.label}</span>
                      {(client.tags ?? []).slice(0, 6).map((tag) => (
                        <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-white">
                          <Tag className="h-3 w-3 text-accent-400" /> {tag}
                        </span>
                      ))}
                      {(client.tags?.length ?? 0) > 6 && <span className="text-xs text-brand-200">+{client.tags!.length - 6}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowChannelPicker(true)}
                    className="inline-flex items-center gap-2 rounded-full bg-accent-400 px-5 py-2.5 text-sm font-bold text-brand-900 shadow-lg shadow-accent-500/30 transition hover:-translate-y-0.5 hover:bg-accent-300"
                  >
                    <MessageSquare className="h-4 w-4" /> Enviar mensaje
                  </button>
                  {client.phone && <HeroButton icon={Phone} label="Llamar" onClick={() => window.open(`tel:${client.phone}`)} />}
                  {client.email && <HeroButton icon={Mail} label="Email" onClick={() => window.open(`mailto:${client.email}`)} />}
                  <HeroButton icon={Pencil} label="Editar" onClick={() => setShowEditModal(true)} />
                </div>
              </div>

              <div className="relative mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { label: "Conversaciones", value: conversationsLoading ? "…" : String(conversations.length), icon: MessageSquare },
                  { label: "Notas", value: notesLoading ? "…" : String(notes.length), icon: StickyNote },
                  { label: "Eventos de conversión", value: contactEventsLoading ? "…" : String(contactEvents.length), icon: Zap },
                  { label: "Último contacto", value: client.lastContactAt ? fmtShortDate(client.lastContactAt) : "—", icon: Clock },
                ].map((s) => (
                  <div key={s.label} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
                    <p className="flex items-center gap-1.5 text-xs text-brand-200">
                      <s.icon className="h-3.5 w-3.5 text-accent-400" /> {s.label}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold">{s.value}</p>
                  </div>
                ))}
              </div>
            </section>

            <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              {/* Información (agrupada según el esquema de campos), en mosaico de dos columnas */}
              <div className="min-w-0 gap-6 [column-width:20rem] [&>*]:mb-6 [&>*]:break-inside-avoid">
                {buildFieldGroups(customFields.length > 0 ? customFields : DEFAULT_FIELDS).map((group) => (
                  <Card key={group.key} title={group.label} icon={GROUP_ICONS[group.key] ?? LayoutList}>
                    <dl className="space-y-4">
                      {group.fields.map((field) => {
                        if (field.fieldKey === "tags") {
                          return (
                            <Field key={field.id} label={field.fieldLabel}>
                              {client.tags && client.tags.length > 0 ? (
                                <span className="flex flex-wrap gap-1.5">
                                  {client.tags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-0.5 text-xs font-semibold text-accent-700 dark:bg-accent-500/15 dark:text-accent-300"
                                    >
                                      <Tag className="h-3 w-3" /> {tag}
                                    </span>
                                  ))}
                                </span>
                              ) : null}
                            </Field>
                          );
                        }
                        if (field.fieldKey === "status") {
                          return (
                            <Field key={field.id} label={field.fieldLabel}>
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${status.bg} ${status.text}`}>{status.label}</span>
                            </Field>
                          );
                        }
                        const value = formatFieldValue(field, client, inboxMap);
                        return (
                          <Field key={field.id} label={field.fieldLabel}>
                            {value}
                          </Field>
                        );
                      })}
                    </dl>
                  </Card>
                ))}

                <Card title="Fechas" icon={Calendar}>
                  <dl className="space-y-4">
                    <Field label="Último contacto">{client.lastContactAt ? new Date(client.lastContactAt).toLocaleString("es-CO") : null}</Field>
                    <Field label="Última actividad">{client.lastActivityAt ? new Date(client.lastActivityAt).toLocaleString("es-CO") : null}</Field>
                    <Field label="Creado">{new Date(client.createdAt).toLocaleString("es-CO")}</Field>
                    <Field label="Actualizado">{new Date(client.updatedAt).toLocaleString("es-CO")}</Field>
                  </dl>
                </Card>
              </div>

              {/* Actividad y relaciones: al lado en pantallas anchas, debajo en las demás */}
              <div className="grid min-w-0 items-start gap-6 md:grid-cols-2 xl:grid-cols-1 [&>*]:min-w-0">
                <Card title="Conversaciones" icon={MessageSquare}>
                  {conversationsLoading ? (
                    <CardSpinner />
                  ) : conversations.length === 0 ? (
                    <Empty icon={MessageSquare} text="No hay conversaciones" action={{ label: "Enviar el primer mensaje", onClick: () => setShowChannelPicker(true) }} />
                  ) : (
                    <div className="space-y-2">
                      {conversations.map((conv) => {
                        const channel = conv.inbox?.channel || "";
                        const channelInfo = CHANNEL_ICONS[channel] || { icon: MessageSquare, color: "text-muted-foreground", bg: "bg-muted" };
                        const ChannelIcon = channelInfo.icon;
                        return (
                          <button
                            key={conv.id}
                            onClick={() => setPreviewConversation(conv)}
                            className="flex w-full items-start gap-3 rounded-2xl border border-border p-3 text-left transition hover:border-brand-300 hover:bg-muted/50"
                          >
                            <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${channelInfo.bg} dark:bg-white/5`}>
                              <ChannelIcon className={`h-4 w-4 ${channelInfo.color}`} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">{conv.inbox?.name || "Mensaje"}</span>
                                {conv.unreadCount > 0 && (
                                  <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-accent-500 px-1.5 text-[10px] font-bold text-white">
                                    {conv.unreadCount}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-muted-foreground">{conv.lastMessage || "Sin mensajes"}</p>
                              {conv.lastMessageAt && <p className="mt-0.5 text-[11px] text-muted-foreground">{new Date(conv.lastMessageAt).toLocaleString("es-CO")}</p>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>

                <Card title="Notas" icon={StickyNote} action={<CardAction label="Agregar" onClick={() => setShowNoteModal(true)} />}>
                  {notesLoading ? (
                    <CardSpinner />
                  ) : notes.length === 0 ? (
                    <Empty icon={StickyNote} text="Sin notas aún" action={{ label: "Crear la primera nota", onClick: () => setShowNoteModal(true) }} />
                  ) : (
                    <div className="space-y-3">
                      {notes.map((note) => {
                        const isAuthor = user?.id === note.authorId;
                        const withinOneHour = Date.now() - new Date(note.createdAt).getTime() < 3600000;
                        const canDelete = isAuthor && withinOneHour;
                        return (
                          <div key={note.id} className="group rounded-2xl bg-muted/50 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div
                                className="flex-1 text-sm leading-relaxed text-foreground [&_a]:text-brand-600 [&_a]:underline dark:[&_a]:text-brand-300 [&_b]:font-semibold [&_ol]:list-decimal [&_ol]:pl-4 [&_ul]:list-disc [&_ul]:pl-4"
                                dangerouslySetInnerHTML={{ __html: note.content }}
                              />
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setNoteToDelete(note.id)}
                                  title="Eliminar nota"
                                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition hover:text-red-500 group-hover:opacity-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              {note.authorName && (
                                <>
                                  <User className="h-3 w-3" />
                                  <span>{note.authorName}</span>
                                  <span>·</span>
                                </>
                              )}
                              <span>{new Date(note.createdAt).toLocaleString("es-CO")}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>

                <Card title="Eventos de conversión" icon={Zap} action={<CardAction label="Registrar" onClick={() => setShowEventForm(true)} />}>
                  {contactEventsLoading ? (
                    <CardSpinner />
                  ) : contactEvents.length === 0 ? (
                    <Empty icon={Zap} text="Sin eventos registrados" hint="Registra hitos como compras, citas o demos." />
                  ) : (
                    <div className="space-y-1">
                      {contactEvents.map((evt) => (
                        <div key={evt.id} className="group flex items-center gap-3 rounded-2xl p-2.5 hover:bg-muted/50">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted">
                            {evt.type === "purchase" && <ShoppingCart className="h-4 w-4 text-green-600" />}
                            {evt.type === "appointment" && <CalendarCheck className="h-4 w-4 text-blue-600" />}
                            {evt.type === "demo" && <Presentation className="h-4 w-4 text-purple-600" />}
                            {evt.type === "qualified" && <Star className="h-4 w-4 text-amber-600" />}
                            {evt.type === "proposal" && <FileText className="h-4 w-4 text-indigo-600" />}
                            {evt.type === "registration" && <UserPlus className="h-4 w-4 text-accent-600" />}
                            {evt.type === "subscription" && <ArrowRightLeft className="h-4 w-4 text-emerald-600" />}
                            {evt.type === "custom" && <Zap className="h-4 w-4 text-muted-foreground" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm font-semibold text-foreground">{evt.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {evt.value && (
                                <strong className="text-foreground">
                                  {Number(evt.value).toLocaleString("es-CO")} {evt.currency} ·{" "}
                                </strong>
                              )}
                              {new Date(evt.createdAt).toLocaleDateString("es-CO")} · {evt.actorName || "Sistema"}
                              {evt.dispatched && <span className="ml-1.5 text-green-600 dark:text-green-400">✓ Reportado a ads</span>}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteContactEvent(evt.id);
                              setContactEvents((prev) => prev.filter((e) => e.id !== evt.id));
                              toast.success("Evento eliminado");
                            }}
                            title="Eliminar evento"
                            className="rounded p-1 text-muted-foreground opacity-0 transition hover:text-red-500 group-hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <ContactOriginCard client={client} tenantId={tenantId} />
                {slug && id && <ContactCompanies slug={slug} tenantId={tenantId} recordId={id} />}

                <Card title="Respuestas de Flows" icon={Workflow}>
                  {flowSubsLoading ? (
                    <CardSpinner />
                  ) : flowSubmissions.length === 0 ? (
                    <Empty icon={Workflow} text="Sin respuestas de Flows" />
                  ) : (
                    <div className="space-y-2">
                      {flowSubmissions.map((sub) => {
                        const completed = sub.status === "completed";
                        const count = Object.keys(sub.responseData || {}).filter((k) => k !== "flow_token" && k !== "completed").length;
                        return (
                          <button
                            key={sub.id}
                            onClick={() => setSelectedSubmission(sub)}
                            className="flex w-full items-start gap-3 rounded-2xl border border-border p-3 text-left transition hover:border-brand-300 hover:bg-muted/50"
                          >
                            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-green-50 dark:bg-green-500/15">
                              <Workflow className="h-4 w-4 text-green-600" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">{sub.flow?.name || "Respuesta de Flow"}</span>
                                <span
                                  className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    completed ? "bg-green-50 text-green-700 dark:bg-green-500/15 dark:text-green-300" : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                                  }`}
                                >
                                  {completed && <CheckCircle2 className="h-2.5 w-2.5" />}
                                  {completed ? "Completado" : "En proceso"}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {count} respuesta{count !== 1 ? "s" : ""} · {new Date(sub.completedAt || sub.createdAt).toLocaleString("es-CO")}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Card>

                <Card title="Actividad" icon={History}>
                  {activitiesLoading ? (
                    <CardSpinner />
                  ) : activities.length === 0 ? (
                    <Empty icon={History} text="Sin actividad registrada" />
                  ) : (
                    <div ref={timelineRef} onScroll={handleTimelineScroll} className="relative max-h-[420px] overflow-y-auto pr-1">
                      <div className="absolute bottom-2 left-[13px] top-2 w-px bg-border" />
                      <div className="space-y-4">
                        {activities.map((activity) => (
                          <TimelineItem key={activity.id} activity={activity} />
                        ))}
                      </div>
                      {loadingMoreActivities && (
                        <div className="flex items-center justify-center py-3">
                          <Loader2 className="h-4 w-4 animate-spin text-brand-500" />
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          </>
        ) : null}
      </div>

      <ConfirmModal
        open={noteToDelete !== null}
        onClose={() => setNoteToDelete(null)}
        onConfirm={async () => {
          if (!noteToDelete) return;
          await deleteNote(noteToDelete);
          setNoteToDelete(null);
          toast.success("Nota eliminada");
          loadNotes();
        }}
        title="Eliminar nota"
        description="La nota se eliminará de la ficha del contacto."
        confirmLabel="Eliminar"
        variant="danger"
      />

      {/* Note Modal */}
      {showNoteModal && client && (
        <AddNoteModal
          client={client}
          onClose={() => setShowNoteModal(false)}
          onSaved={() => { setShowNoteModal(false); toast.success("Nota guardada"); loadNotes(); }}
        />
      )}

      {/* Edit Contact Modal */}
      {showEditModal && client && (
        <EditRecordModal
          tenantId={tenantId}
          client={client}
          onClose={() => setShowEditModal(false)}
          onUpdated={(updated) => {
            setClient(updated);
            setShowEditModal(false);
            toast.success("Contacto actualizado");
          }}
        />
      )}

      {/* Conversation Preview Modal */}
      {previewConversation && (
        <ConversationPreviewModal
          conversation={previewConversation}
          onClose={() => setPreviewConversation(null)}
          onGoToConversation={() => { navigate(`/${slug}/comunicaciones/conversaciones/${previewConversation.id}`); }}
        />
      )}

      {/* Flow Submission Modal */}
      {selectedSubmission && (
        <FlowSubmissionModal
          submission={selectedSubmission}
          onClose={() => setSelectedSubmission(null)}
        />
      )}

      {/* Channel Picker Modal (Mensaje) */}
      {showChannelPicker && id && (
        <ChannelPickerModal
          tenantId={tenantId}
          recordId={id}
          conversations={conversations}
          onClose={() => setShowChannelPicker(false)}
          onSelect={(conversation) => {
            setShowChannelPicker(false);
            navigate(`/${slug}/comunicaciones/conversaciones/${conversation.id}`);
          }}
        />
      )}

      {/* Event Registration Modal */}
      {showEventForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-900/50" onClick={() => setShowEventForm(false)}>
          <div className="w-full max-w-md bg-card text-card-foreground rounded-2xl shadow-xl border border-border overflow-hidden" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="px-6 py-5 border-b border-border bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-500/10 dark:to-orange-500/10">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center">
                  <Zap className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-foreground">Registrar evento de conversión</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Este evento queda en el historial del contacto y puede notificarse a plataformas de ads</p>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-5">
              {/* Event Type Selection */}
              <div>
                <label className="block text-xs font-medium text-foreground mb-2">¿Qué ocurrió?</label>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'purchase', label: 'Compra', desc: 'Venta cerrada', icon: ShoppingCart, color: 'text-green-600' },
                    { value: 'appointment', label: 'Cita', desc: 'Reunión agendada', icon: CalendarCheck, color: 'text-blue-600' },
                    { value: 'demo', label: 'Demo', desc: 'Demostración realizada', icon: Presentation, color: 'text-purple-600' },
                    { value: 'qualified', label: 'Calificado', desc: 'Lead cualificado', icon: Star, color: 'text-amber-600' },
                    { value: 'proposal', label: 'Propuesta', desc: 'Cotización enviada', icon: FileText, color: 'text-indigo-600' },
                    { value: 'registration', label: 'Registro', desc: 'Se registró', icon: UserPlus, color: 'text-accent-600' },
                    { value: 'subscription', label: 'Suscripción', desc: 'Plan activado', icon: ArrowRightLeft, color: 'text-emerald-600' },
                    { value: 'custom', label: 'Otro', desc: 'Evento personalizado', icon: Zap, color: 'text-gray-600' },
                  ] as const).map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = eventForm.type === opt.value;
                    return (
                      <button
                        key={opt.value}
                        onClick={() => setEventForm({ ...eventForm, type: opt.value, name: eventForm.name || opt.label })}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all ${isSelected ? "border-brand-500 bg-brand-50/50 dark:bg-brand-700/30 ring-1 ring-brand-500/20" : "border-border hover:bg-muted"}`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${isSelected ? opt.color : "text-muted-foreground"}`} />
                        <div>
                          <p className={`text-sm font-medium ${isSelected ? "text-foreground" : "text-foreground"}`}>{opt.label}</p>
                          <p className="text-[10px] text-muted-foreground">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Event Name */}
              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">Nombre del evento</label>
                <input
                  type="text"
                  value={eventForm.name}
                  onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                  placeholder="Ej: Compra Plan Premium, Demo producto, Cita presencial..."
                  className="w-full px-3.5 py-2.5 text-sm border border-border bg-background text-foreground placeholder:text-muted-foreground rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400"
                />
                <p className="text-[11px] text-muted-foreground mt-1">Describe brevemente qué pasó con este contacto</p>
              </div>

              {/* Value */}
              <div>
                <label className="block text-xs font-medium text-foreground mb-1.5">Valor monetario <span className="text-muted-foreground font-normal">(opcional)</span></label>
                <div className="flex gap-2">
                  <NumberField
                    min={0}
                    value={eventForm.value === "" ? null : Number(eventForm.value)}
                    onChange={(v) => setEventForm({ ...eventForm, value: v == null ? "" : String(v) })}
                    placeholder="0"
                    className="flex-1 px-3.5 py-2.5 text-sm border border-border bg-background text-foreground placeholder:text-muted-foreground rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400"
                  />
                  <select
                    value={eventForm.currency}
                    onChange={(e) => setEventForm({ ...eventForm, currency: e.target.value })}
                    className="w-24 px-3 py-2.5 text-sm border border-border bg-background text-foreground rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400"
                  >
                    <option value="COP">COP</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="MXN">MXN</option>
                  </select>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Si este evento tiene un valor de venta, se reportará a las plataformas de ads</p>
              </div>

              {/* Info box */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50 border border-blue-100 dark:bg-blue-500/10 dark:border-blue-500/25">
                <svg className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <p className="text-[11px] text-blue-700 dark:text-blue-300 leading-relaxed">
                  Si este contacto llegó desde un anuncio (Google, Meta, TikTok), este evento se reportará automáticamente a la plataforma de ads como una conversión.
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-border bg-muted flex items-center justify-end gap-3">
              <button
                onClick={() => setShowEventForm(false)}
                className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleCreateEvent}
                disabled={!eventForm.name}
                className="px-5 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-colors disabled:opacity-50 shadow-sm"
              >
                Registrar evento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const GROUP_ICONS: Record<string, React.ElementType> = {
  identificacion: IdCard,
  contacto: Phone,
  demografia: Users,
  ubicacion: MapPin,
  segmentacion: Target,
  consentimiento: ShieldCheck,
  actividad: History,
};

const fmtShortDate = (iso: string) => new Date(iso).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

/** Tarjeta de la ficha, con el mismo estilo de las tarjetas del sitio web y de los planes. */
function Card({ title, icon: Icon, action, children }: { title: string; icon?: React.ElementType; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-3xl border border-border bg-card p-6 shadow-sm">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-base font-extrabold text-foreground">
          {Icon && (
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
              <Icon className="h-4 w-4" />
            </span>
          )}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function CardAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full border border-brand-700 px-3 py-1 text-xs font-bold text-brand-800 transition hover:bg-brand-50 dark:border-brand-400 dark:text-brand-100 dark:hover:bg-brand-700/30"
    >
      <Plus className="h-3.5 w-3.5" /> {label}
    </button>
  );
}

function CardSpinner() {
  return (
    <div className="flex items-center justify-center py-6">
      <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
    </div>
  );
}

function Empty({ icon: Icon, text, hint, action }: { icon: React.ElementType; text: string; hint?: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center">
      <Icon className="mx-auto mb-2 h-7 w-7 text-muted-foreground/40" />
      <p className="text-sm text-muted-foreground">{text}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground/80">{hint}</p>}
      {action && (
        <button type="button" onClick={action.onClick} className="mt-2 text-xs font-bold text-brand-700 hover:underline dark:text-brand-200">
          {action.label}
        </button>
      )}
    </div>
  );
}

/** Un dato de la ficha: etiqueta arriba y valor debajo; sin valor muestra un guion tenue. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={`mt-1 break-words text-sm ${empty ? "text-muted-foreground/50" : "font-semibold text-foreground"}`}>{empty ? "—" : children}</dd>
    </div>
  );
}

function HeroButton({ icon: Icon, label, onClick }: { icon: React.ElementType; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
}

function AdPlatformIcon({ platform }: { platform: string }) {
  if (platform === "meta") return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="#1877F2"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>;
  if (platform === "google") return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>;
  if (platform === "tiktok") return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="#000"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.88 2.89 2.89 0 01-2.88-2.88 2.89 2.89 0 012.88-2.88c.28 0 .56.04.82.11v-3.5a6.37 6.37 0 00-.82-.05A6.34 6.34 0 003.15 15.7a6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.34-6.34V9.4a8.16 8.16 0 004.76 1.52v-3.4a4.85 4.85 0 01-1-.83z"/></svg>;
  if (platform === "linkedin") return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="#0A66C2"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>;
  return <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="#6B7280" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>;
}

function TimelineItem({ activity }: { activity: ActivityRecord }) {
  const iconMap: Record<string, { icon: React.ElementType; bg: string; color: string }> = {
    status_changed: { icon: ArrowRightLeft, bg: "bg-blue-100 dark:bg-blue-500/15", color: "text-blue-600 dark:text-blue-400" },
    assigned: { icon: UserPlus, bg: "bg-indigo-100 dark:bg-indigo-500/15", color: "text-indigo-600 dark:text-indigo-400" },
    note_created: { icon: StickyNote, bg: "bg-amber-100 dark:bg-amber-500/15", color: "text-amber-600 dark:text-amber-400" },
    message_received: { icon: MessageSquare, bg: "bg-green-100 dark:bg-green-500/15", color: "text-green-600 dark:text-green-400" },
    message_sent: { icon: Send, bg: "bg-emerald-100 dark:bg-emerald-500/15", color: "text-emerald-600 dark:text-emerald-400" },
    contact_created: { icon: Plus, bg: "bg-muted", color: "text-muted-foreground" },
    contact_updated: { icon: Pencil, bg: "bg-muted", color: "text-muted-foreground" },
    tag_added: { icon: Tag, bg: "bg-purple-100 dark:bg-purple-500/15", color: "text-purple-600 dark:text-purple-400" },
    tag_removed: { icon: Tag, bg: "bg-red-100 dark:bg-red-500/15", color: "text-red-600 dark:text-red-400" },
    conversion_event: { icon: Zap, bg: "bg-amber-100 dark:bg-amber-500/15", color: "text-amber-600 dark:text-amber-400" },
  };
  const config = iconMap[activity.type] || { icon: Clock, bg: "bg-muted", color: "text-muted-foreground" };
  const Icon = config.icon;

  return (
    <div className="flex items-start gap-3 relative">
      <div className={`h-[22px] w-[22px] rounded-full ${config.bg} flex items-center justify-center shrink-0 z-10`}>
        <Icon className={`h-3 w-3 ${config.color}`} />
      </div>
      <div className="flex-1 min-w-0 pt-0.5">
        <p className="text-xs text-foreground">{activity.description || activity.type}</p>
        <div className="flex items-center gap-2 mt-0.5">
          {activity.actorName && <span className="text-[11px] text-muted-foreground">{activity.actorName}</span>}
          <span className="text-[11px] text-muted-foreground">{new Date(activity.createdAt).toLocaleString("es-CO")}</span>
        </div>
      </div>
    </div>
  );
}

// El modal de detalle de respuesta de Flow se extrajo a un componente
// compartido para reutilizarlo también en el chat: ver
// components/flow-builder/FlowSubmissionModal.
