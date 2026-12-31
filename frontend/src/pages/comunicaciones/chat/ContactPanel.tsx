import { useEffect, useMemo, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Phone,
  Mail,
  IdCard,
  MapPin,
  Building2,
  Tag,
  ExternalLink,
  FileText,
  ImageIcon,
  Video,
  Music,
  Loader2,
  BadgeCheck,
  BellOff,
  UserRound,
  Megaphone,
  MessagesSquare,
  StickyNote,
  Images,
  UserX,
  AlertCircle,
} from "lucide-react";
import { getClient, getConversationsByRecord, getNotes } from "@/services/api";
import type { ClientRecord, ConversationRecord, NoteRecord } from "@/services/api";
import { chatApi } from "./api";
import { normalizeConvStatus } from "./types";
import type { Message, TenantMember } from "./types";
import { fullPhoneDigits } from "@/lib/phone";

/**
 * Panel lateral con el resumen del contacto de la conversación activa.
 * Se monta solo en pantallas grandes (ver Conversaciones.tsx) y es autónomo:
 * carga sus propios datos y cada bloque maneja su carga y su error, así un
 * fallo aquí no afecta al chat.
 */
export interface ContactPanelProps {
  conversationId: string;
  recordId: string | null;
  contactId: string;
  fallbackName: string;
  slug?: string;
  tenantMembers: TenantMember[];
  /** Cambia cuando el contacto se edita desde el chat, para recargar. */
  refreshKey?: string;
  /** Abre otra conversación del contacto. Devuelve false si no está en la lista actual. */
  onOpenConversation: (conversationId: string) => boolean;
}

type Async<T> = { status: "loading" } | { status: "error" } | { status: "ready"; data: T };

/** Ejecuta `load` cuando cambian las dependencias; ignora respuestas viejas. */
function useAsync<T>(load: (() => Promise<T>) | null, deps: unknown[]): Async<T> {
  const [state, setState] = useState<Async<T>>({ status: "loading" });
  useEffect(() => {
    setState({ status: "loading" });
    if (!load) return;
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  CC: "Cédula de ciudadanía",
  CE: "Cédula de extranjería",
  NIT: "NIT",
  TI: "Tarjeta de identidad",
  pasaporte: "Pasaporte",
  RUT: "RUT",
};

const CONV_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  open: { label: "Abierta", className: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  pending: { label: "Pendiente", className: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  resolved: { label: "Resuelta", className: "bg-muted text-muted-foreground" },
};

const dateFmt = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", year: "numeric" });

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dateFmt.format(d);
}

function mediaIcon(type: string) {
  switch (type) {
    case "image":
    case "sticker":
      return ImageIcon;
    case "video":
      return Video;
    case "audio":
      return Music;
    default:
      return FileText;
  }
}

export default function ContactPanel({
  conversationId,
  recordId,
  contactId,
  fallbackName,
  slug,
  tenantMembers,
  refreshKey,
  onOpenConversation,
}: ContactPanelProps) {
  const navigate = useNavigate();
  const [notInListId, setNotInListId] = useState<string | null>(null);

  const record = useAsync<ClientRecord>(recordId ? () => getClient(recordId) : null, [recordId, refreshKey]);
  const conversations = useAsync<ConversationRecord[]>(
    recordId ? () => getConversationsByRecord(recordId, 10).then((r) => r.data) : null,
    [recordId],
  );
  const notes = useAsync<{ items: NoteRecord[]; total: number }>(
    recordId ? () => getNotes(recordId, 1, 3).then((r) => ({ items: r.data, total: r.total })) : null,
    [recordId],
  );
  const media = useAsync<Message[]>(
    () =>
      chatApi
        .get<Message[]>(`/chats/conversations/${conversationId}/media`, { params: { limit: 9 } })
        .then((r) => r.data),
    [conversationId],
  );

  const client = record.status === "ready" ? record.data : null;

  const displayName = useMemo(() => {
    if (client) {
      if (client.fullName) return client.fullName;
      const parts = [client.firstName, client.lastName].filter(Boolean);
      if (parts.length > 0) return parts.join(" ");
    }
    return fallbackName;
  }, [client, fallbackName]);

  const phone = fullPhoneDigits(client) || (contactId && !contactId.includes(".") ? contactId : null);
  const location = client ? [client.city, client.region].filter(Boolean).join(", ") || null : null;
  const documentLabel = client?.documentType
    ? DOCUMENT_TYPE_LABELS[client.documentType] || client.documentType
    : null;
  const assignee = client?.assignedTo
    ? tenantMembers.find((m) => m.userId === client.assignedTo)?.user.name ?? "Agente no encontrado"
    : null;
  const otherConversations =
    conversations.status === "ready" ? conversations.data.filter((c) => c.id !== conversationId) : [];
  const goToRecord = () => {
    if (slug && recordId) navigate(`/${slug}/clients/${recordId}`);
  };

  return (
    <aside className="w-80 shrink-0 border-l border-border bg-background flex flex-col min-h-0">
      {/* Encabezado */}
      <div className="px-5 pt-6 pb-5 border-b border-border flex flex-col items-center text-center gap-1.5">
        {client?.avatarUrl ? (
          <img src={client.avatarUrl} alt={displayName} className="h-16 w-16 rounded-full object-cover" />
        ) : (
          <div className="h-16 w-16 rounded-full bg-brand-50 dark:bg-brand-700 flex items-center justify-center text-2xl font-bold text-brand-600 dark:text-brand-100">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <h2 className="mt-1 text-sm font-extrabold text-foreground break-words max-w-full tracking-tight">{displayName}</h2>
        {phone && <p className="text-xs text-muted-foreground">+{phone}</p>}
        {client?.status && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-muted text-[11px] font-medium text-muted-foreground capitalize">
            {client.status}
          </span>
        )}
        {recordId && slug && (
          <button
            onClick={goToRecord}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-border text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ver ficha completa
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
        {!recordId ? (
          <div className="flex flex-col items-center text-center gap-2 py-6 text-muted-foreground">
            <UserX className="h-8 w-8 opacity-50" />
            <p className="text-sm text-foreground font-medium">Sin contacto vinculado</p>
            <p className="text-xs">
              Esta conversación todavía no está asociada a un contacto del CRM, por eso solo se muestra el
              identificador del canal.
            </p>
          </div>
        ) : record.status === "loading" ? (
          <Spinner />
        ) : record.status === "error" ? (
          <BlockError text="No se pudo cargar el contacto." />
        ) : (
          <>
            <Section title="Información">
              {phone && <InfoRow icon={Phone} label="Teléfono" value={`+${phone}`} />}
              {client?.email && <InfoRow icon={Mail} label="Correo" value={client.email} />}
              {client?.documentNumber && (
                <InfoRow icon={IdCard} label={documentLabel || "Documento"} value={client.documentNumber} />
              )}
              {client?.company && <InfoRow icon={Building2} label="Empresa" value={client.company} />}
              {location && <InfoRow icon={MapPin} label="Ubicación" value={location} />}
              <InfoRow icon={UserRound} label="Asignado a" value={assignee ?? "Sin asignar"} />
            </Section>

            <Section title="Consentimiento">
              <ConsentRow label="WhatsApp" on={!!client?.optInWhatsapp} />
              <ConsentRow label="Correo" on={!!client?.optInEmail} />
            </Section>

            {(client?.firstTouchPlatform || client?.source) && (
              <Section title="Origen">
                {client?.source && <InfoRow icon={Megaphone} label="Fuente" value={client.source} />}
                {client?.firstTouchPlatform && (
                  <InfoRow
                    icon={Megaphone}
                    label={`Primer anuncio${formatDate(client.firstTouchAt) ? ` · ${formatDate(client.firstTouchAt)}` : ""}`}
                    value={[client.firstTouchPlatform, client.firstTouchCampaign].filter(Boolean).join(" · ")}
                  />
                )}
              </Section>
            )}

            <Section title="Etiquetas">
              {client?.tags && client.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {client.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-xs text-foreground"
                    >
                      <Tag className="h-3 w-3 text-muted-foreground" />
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <Empty text="Sin etiquetas." />
              )}
            </Section>
          </>
        )}

        {recordId && (
          <Section title="Otras conversaciones" icon={MessagesSquare}>
            {conversations.status === "loading" ? (
              <Spinner small />
            ) : conversations.status === "error" ? (
              <BlockError text="No se pudieron cargar." />
            ) : otherConversations.length === 0 ? (
              <Empty text="Es la única conversación con este contacto." />
            ) : (
              <ul className="space-y-1">
                {otherConversations.map((c) => {
                  const st = CONV_STATUS_LABELS[normalizeConvStatus(c.status)] ?? CONV_STATUS_LABELS.open;
                  return (
                    <li key={c.id}>
                      <button
                        onClick={() => setNotInListId(onOpenConversation(c.id) ? null : c.id)}
                        className="w-full text-left rounded-lg px-2.5 py-2 -mx-2.5 hover:bg-muted transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex-1 min-w-0 truncate text-xs font-medium text-foreground">
                            {c.inbox?.name ?? "Canal"}
                          </span>
                          <span className={`shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${st.className}`}>
                            {st.label}
                          </span>
                        </div>
                        {c.lastMessage && <p className="mt-0.5 text-xs text-muted-foreground truncate">{c.lastMessage}</p>}
                        {notInListId === c.id && (
                          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                            No aparece en la lista actual. Revisa los filtros o ábrela desde la ficha.
                          </p>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        )}

        {recordId && (
          <Section
            title="Notas recientes"
            icon={StickyNote}
            action={
              notes.status === "ready" && notes.data.total > notes.data.items.length && slug ? (
                <button onClick={goToRecord} className="text-[11px] text-brand-600 hover:underline">
                  Ver todas ({notes.data.total})
                </button>
              ) : null
            }
          >
            {notes.status === "loading" ? (
              <Spinner small />
            ) : notes.status === "error" ? (
              <BlockError text="No se pudieron cargar." />
            ) : notes.data.items.length === 0 ? (
              <Empty text="Sin notas. Puedes agregarlas desde la ficha del contacto." />
            ) : (
              <ul className="space-y-2">
                {notes.data.items.map((n) => (
                  <li key={n.id} className="rounded-lg bg-muted/50 px-3 py-2">
                    <p className="text-xs text-foreground whitespace-pre-wrap line-clamp-4">{n.content}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {[n.authorName, formatDate(n.createdAt)].filter(Boolean).join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}

        <Section title="Archivos de esta conversación" icon={Images}>
          {media.status === "loading" ? (
            <Spinner small />
          ) : media.status === "error" ? (
            <BlockError text="No se pudieron cargar." />
          ) : media.data.length === 0 ? (
            <Empty text="No hay archivos compartidos." />
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {media.data.map((m) => {
                const isImage = m.messageType === "image" || m.messageType === "sticker";
                const Icon = mediaIcon(m.messageType);
                return (
                  <a
                    key={m.id}
                    href={m.mediaUrl || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="aspect-square rounded-md border border-border overflow-hidden bg-muted flex items-center justify-center hover:border-brand-300 transition-colors"
                    title={m.content || undefined}
                  >
                    {isImage && m.mediaUrl ? (
                      <img src={m.mediaUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <Icon className="h-5 w-5 text-muted-foreground" />
                    )}
                  </a>
                );
              })}
            </div>
          )}
        </Section>
      </div>
    </aside>
  );
}

function Section({
  title,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  icon?: ComponentType<{ className?: string }>;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-1.5">
        {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground" />}
        <h3 className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <p className="text-xs text-foreground break-words">{value}</p>
      </div>
    </div>
  );
}

function ConsentRow({ label, on }: { label: string; on: boolean }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {on ? (
        <BadgeCheck className="h-4 w-4 text-emerald-500 shrink-0" />
      ) : (
        <BellOff className="h-4 w-4 text-muted-foreground shrink-0" />
      )}
      <span className="text-foreground">
        {label}: {on ? "Suscrito" : "No suscrito"}
      </span>
    </div>
  );
}

function Spinner({ small }: { small?: boolean }) {
  return (
    <div className={`flex items-center justify-center text-muted-foreground ${small ? "py-2" : "py-8"}`}>
      <Loader2 className={`${small ? "h-4 w-4" : "h-5 w-5"} animate-spin`} />
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-xs text-muted-foreground">{text}</p>;
}

function BlockError({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      {text}
    </p>
  );
}
