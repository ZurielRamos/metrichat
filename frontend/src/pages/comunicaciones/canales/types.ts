/** Canal (bandeja) tal como lo devuelve `GET /chats/inboxes/:id`. */
export interface ChannelInbox {
  id: string;
  tenantId: string;
  name: string;
  channel: string;
  status: string;
  channelName: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  pageId: string | null;
  accessToken: string | null;
  metadata: Record<string, any> | null;
  createdAt: string;
}

/** Props de la vista de creación de un canal. */
export interface WizardProps {
  slug: string;
  tenantId: string;
}

/** Props de la vista de detalle de un canal. */
export interface DetailProps {
  inboxId: string;
  slug: string;
  tenantId: string;
}
