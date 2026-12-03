import type { ComponentType } from "react";
import { MessageCircle, Phone, Smartphone } from "lucide-react";
import { EmailIcon, FormIcon, GenericChatIcon, InstagramIcon, MessengerIcon, WhatsAppIcon } from "@/components/ChannelIcons";
import type { DetailProps, WizardProps } from "./types";
import { CallWizard } from "./wizard/CallWizard";
import { EmailWizard } from "./wizard/EmailWizard";
import { SmsWizard } from "./wizard/SmsWizard";
import { WhatsAppWizard } from "./wizard/WhatsAppWizard";
import { CallDetail } from "./detail/CallDetail";
import { EmailDetail } from "./detail/EmailDetail";
import { SmsDetail } from "./detail/SmsDetail";

/**
 * Definición de un canal. `Wizard` y `Detail` son las vistas propias del canal;
 * los que no las tienen todavía usan el flujo y el detalle genéricos (ver `LegacyDetail`
 * y `NewInbox`).
 */
export interface ChannelDef {
  /** Valor guardado en el canal (`inbox.channel`). */
  key: string;
  /** Segmento de la URL de creación: `/canales/nuevo/<segment>`. */
  segment: string;
  label: string;
  description: string;
  Icon: ComponentType<{ className?: string }>;
  color: string;
  bg: string;
  Wizard?: ComponentType<WizardProps>;
  Detail?: ComponentType<DetailProps>;
}

export const CHANNELS: ChannelDef[] = [
  { key: "whatsapp", segment: "whatsapp", label: "WhatsApp", description: "Conecta tu número de WhatsApp Business", Icon: WhatsAppIcon, color: "text-green-600", bg: "bg-green-50", Wizard: WhatsAppWizard },
  { key: "messenger", segment: "messenger", label: "Facebook Messenger", description: "Conecta tu página de Facebook", Icon: MessengerIcon, color: "text-blue-600", bg: "bg-blue-50" },
  { key: "instagram", segment: "instagram", label: "Instagram", description: "Conecta tu cuenta de Instagram", Icon: InstagramIcon, color: "text-pink-600", bg: "bg-pink-50" },
  { key: "sms", segment: "sms", label: "SMS", description: "Envía mensajes de texto a tus contactos", Icon: Smartphone, color: "text-sky-600", bg: "bg-sky-50", Wizard: SmsWizard, Detail: SmsDetail },
  { key: "llamada", segment: "llamada", label: "Llamada", description: "Realiza llamadas automáticas a tus contactos", Icon: Phone, color: "text-purple-600", bg: "bg-purple-50", Wizard: CallWizard, Detail: CallDetail },
  { key: "email_transaccional", segment: "email", label: "Email", description: "Envía correos desde tu propio dominio", Icon: EmailIcon, color: "text-orange-600", bg: "bg-orange-50", Wizard: EmailWizard, Detail: EmailDetail },
  { key: "form", segment: "formulario", label: "Formulario", description: "Recibe mensajes desde un formulario web", Icon: FormIcon, color: "text-violet-600", bg: "bg-violet-50" },
  { key: "chat", segment: "chat", label: "Chat", description: "Chat en vivo para tu sitio web", Icon: MessageCircle, color: "text-accent-600", bg: "bg-accent-50" },
  { key: "evolution", segment: "chat-generico", label: "Chat Genérico", description: "Conecta un número de WhatsApp vía QR", Icon: GenericChatIcon, color: "text-emerald-600", bg: "bg-emerald-50" },
];

export const channelByKey = (key: string) => CHANNELS.find((c) => c.key === key);
export const channelBySegment = (segment: string) => CHANNELS.find((c) => c.segment === segment);
