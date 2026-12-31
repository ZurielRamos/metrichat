import { BillingService } from '../billing/billing.service';
import { fetchTemplateCategory } from '../billing/template-billing';
import { Injectable, Logger } from '@nestjs/common';
import { withMessagingAccount } from '../chats/whatsapp-messaging-account.util';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContactEvent } from './contact-event.entity';
import { WooHook } from './woo-hook.entity';
import { Inbox } from '../chats/inbox.entity';
import { Conversation } from '../chats/conversation.entity';
import { Message } from '../chats/message.entity';
import { Activity } from '../records/activity.entity';
import { ConversionsService } from './conversions.service';
import { fullPhoneDigits } from '../common/phone.util';

export interface CreateContactEventParams {
  tenantId: string;
  recordId: string;
  type: string;
  name: string;
  value?: number;
  currency?: string;
  metadata?: Record<string, any>;
  source?: string;
  actorId?: string;
  actorName?: string;
  /** Conversación en la que ocurrió (p. ej. registrada desde el chat). */
  conversationId?: string;
  /**
   * Disparador de las reglas de conversión. Por defecto el propio tipo (`type`/`type`); un cambio
   * de estado usa `status_changed`/<estado>.
   */
  trigger?: { type: string; value: string };
}

@Injectable()
export class ContactEventsService {
  private readonly logger = new Logger(ContactEventsService.name);

  constructor(
    @InjectRepository(ContactEvent)
    private readonly contactEventRepo: Repository<ContactEvent>,
    @InjectRepository(WooHook)
    private readonly wooHookRepo: Repository<WooHook>,
    @InjectRepository(Inbox)
    private readonly inboxRepo: Repository<Inbox>,
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
    @InjectRepository(Activity)
    private readonly activityRepo: Repository<Activity>,
    private readonly conversionsService: ConversionsService,
    private readonly billing: BillingService,
  ) {}

  /**
   * Create a contact event and optionally dispatch conversions to ad platforms.
   */
  async create(params: CreateContactEventParams): Promise<ContactEvent> {
    const occurredAt = new Date();
    const attribution = await this.conversionsService
      .resolveAttribution(params.tenantId, params.recordId, occurredAt)
      .catch((err) => {
        this.logger.warn(`[ContactEvent] No se pudo resolver la atribución: ${err?.message || err}`);
        return null;
      });
    const conversation = await this.findConversationFor(
      params.recordId,
      params.conversationId ?? attribution?.adEvent?.conversationId ?? null,
    );
    const event = this.contactEventRepo.create({
      adEventId: attribution?.adEvent?.id ?? null,
      attributionModel: attribution?.model ?? null,
      attributionReason: attribution?.reason ?? null,
      conversationId: conversation?.id ?? null,
      // Se acredita a quien atendía la conversación; si no había, a quien la registró a mano.
      agentId: conversation?.assignedUserId ?? (params.source === 'manual' || !params.source ? params.actorId ?? null : null),
      tenantId: params.tenantId,
      recordId: params.recordId,
      type: params.type,
      name: params.name,
      value: params.value ?? null,
      currency: params.currency || 'COP',
      metadata: params.metadata || null,
      source: params.source || 'manual',
      actorId: params.actorId || null,
      actorName: params.actorName || null,
      dispatched: false,
    });

    const saved = await this.contactEventRepo.save(event);

    // Log activity in the contact timeline
    if (params.recordId) {
      this.activityRepo.save(this.activityRepo.create({
        tenantId: params.tenantId,
        recordId: params.recordId,
        type: 'conversion_event',
        description: `Evento de conversión: ${params.name}`,
        metadata: {
          eventType: params.type,
          value: params.value,
          currency: params.currency,
          source: params.source,
        },
        actorName: params.source === 'api' ? 'Metri.chat Control (WordPress)' : params.actorName || null,
        actorId: params.actorId || null,
      })).catch((err) => {
        this.logger.warn(`[ContactEvent] Failed to log activity:`, err);
      });
    }

    // Try to dispatch conversion to ad platforms
    this.dispatchIfConfigured(saved, params.trigger).catch((err) => {
      this.logger.warn(`[ContactEvent] Failed to dispatch conversion for event ${saved.id}:`, err);
    });

    // Execute WooCommerce hooks if event came from woocommerce/api
    if (params.source === 'api' || params.metadata?.source === 'woocommerce') {
      this.executeWooHooks(saved).catch((err) => {
        this.logger.warn(`[ContactEvent] Failed to execute woo hooks for event ${saved.id}:`, err);
      });
    }

    return saved;
  }

  /**
   * Check if there are ConversionEvents configured for this event type
   * and dispatch to the corresponding ad platforms.
   */
  private async dispatchIfConfigured(event: ContactEvent, trigger?: { type: string; value: string }): Promise<void> {
    // Get the contact's email/phone for matching
    const record = await this.contactEventRepo.manager.query(
      'SELECT email, phone, country_code FROM clients WHERE id = $1',
      [event.recordId],
    );
    const email = record?.[0]?.email || undefined;
    const phone = fullPhoneDigits({ phone: record?.[0]?.phone, countryCode: record?.[0]?.country_code }) || undefined;

    const logs = await this.conversionsService.dispatchConversion({
      tenantId: event.tenantId,
      recordId: event.recordId,
      triggerType: trigger?.type ?? event.type,
      triggerValue: trigger?.value ?? event.type, // for contact events, type IS the trigger value
      value: event.value != null ? Number(event.value) : undefined,
      email,
      phone,
      contactEventId: event.id,
      attributedAdEventId: event.adEventId,
      occurredAt: event.createdAt,
    });
    // `dispatched` se marca cuando la plataforma confirma (ver ConversionDispatchWorker).
    const queued = logs.filter((l) => l.status === 'queued').length;
    if (logs.length > 0) {
      this.logger.log(`[ContactEvent] Evento ${event.id}: ${queued} envío(s) encolado(s), ${logs.length - queued} omitido(s)`);
    }
  }

  /**
   * Una conversión por cambio de estado: solo se registra si hay una regla activa para ese estado
   * (`status_changed`/<estado>). Así aparece en el historial del contacto, queda atribuida al
   * anuncio y se envía como cualquier otra.
   */
  async recordStatusConversion(params: {
    tenantId: string;
    recordId: string;
    status: string;
    actorId?: string;
    actorName?: string;
  }): Promise<ContactEvent | null> {
    const rule = await this.contactEventRepo.manager.query(
      `SELECT name, default_value, currency FROM conversion_events
        WHERE tenant_id = $1 AND trigger_type = 'status_changed' AND trigger_value = $2 AND is_active = true
        ORDER BY created_at LIMIT 1`,
      [params.tenantId, params.status],
    );
    if (!rule?.[0]) return null;
    return this.create({
      tenantId: params.tenantId,
      recordId: params.recordId,
      type: 'status_change',
      name: rule[0].name,
      value: rule[0].default_value != null ? Number(rule[0].default_value) : undefined,
      currency: rule[0].currency || undefined,
      metadata: { status: params.status },
      source: 'status_change',
      actorId: params.actorId,
      actorName: params.actorName,
      trigger: { type: 'status_changed', value: params.status },
    });
  }

  /**
   * Conversación a la que pertenece una conversión: la indicada (si es del contacto) o, si no, la
   * del contacto con actividad más reciente.
   */
  private async findConversationFor(recordId: string, preferredId: string | null): Promise<Conversation | null> {
    if (preferredId) {
      const preferred = await this.conversationRepo.findOne({ where: { id: preferredId, recordId } });
      if (preferred) return preferred;
    }
    return this.conversationRepo.findOne({
      where: { recordId },
      order: { lastMessageAt: { direction: 'DESC', nulls: 'LAST' } },
    });
  }

  /**
   * Execute WooCommerce hooks configured for this event type.
   * Handles: tag assignment and logging (notifications handled separately).
   */
  private async executeWooHooks(event: ContactEvent): Promise<void> {
    const hooks = await this.wooHookRepo.find({
      where: { tenantId: event.tenantId, event: event.type, enabled: true },
    });

    if (hooks.length === 0) return;

    for (const hook of hooks) {
      try {
        switch (hook.actionType) {
          case 'tag':
            if (hook.config.tagName && event.recordId) {
              // Add tag to contact
              const existingTags = await this.contactEventRepo.manager.query(
                'SELECT tags FROM clients WHERE id = $1',
                [event.recordId],
              );
              const currentTags: string[] = existingTags?.[0]?.tags || [];
              if (!currentTags.includes(hook.config.tagName)) {
                await this.contactEventRepo.manager.query(
                  'UPDATE clients SET tags = tags || $1::jsonb, updated_at = now() WHERE id = $2',
                  [JSON.stringify([hook.config.tagName]), event.recordId],
                );
                this.logger.log(`[WooHook] Added tag "${hook.config.tagName}" to record ${event.recordId}`);
              }
            }
            break;

          case 'conversion':
            // The conversion dispatch already happens via dispatchIfConfigured
            // This hook type is informational — we log it
            this.logger.log(`[WooHook] Conversion hook matched: ${hook.config.conversionName || event.type}`);
            break;

          case 'notification':
            if (hook.config.inboxId && hook.config.channel === 'whatsapp' && hook.config.templateName) {
              await this.sendWhatsAppNotification(hook, event);
            } else {
              this.logger.log(`[WooHook] Notification hook triggered for record ${event.recordId} via ${hook.config.channel} (non-whatsapp, skipped)`);
            }
            break;
        }
      } catch (err) {
        this.logger.warn(`[WooHook] Error executing hook ${hook.id}:`, err);
      }
    }
  }

  /**
   * Send a WhatsApp template notification for a WooHook.
   */
  private async sendWhatsAppNotification(hook: WooHook, event: ContactEvent): Promise<void> {
    const inbox = await this.inboxRepo.findOneBy({ id: hook.config.inboxId });
    if (!inbox || !inbox.accessToken || !inbox.phoneNumberId) {
      this.logger.warn(`[WooHook] Inbox ${hook.config.inboxId} not found or missing credentials`);
      return;
    }

    // Get contact phone
    const contact = await this.contactEventRepo.manager.query(
      'SELECT phone, country_code, first_name, last_name, email FROM clients WHERE id = $1',
      [event.recordId],
    );
    const phone = fullPhoneDigits({ phone: contact?.[0]?.phone, countryCode: contact?.[0]?.country_code });
    if (!phone) {
      this.logger.warn(`[WooHook] No phone for record ${event.recordId}, skipping WhatsApp`);
      return;
    }

    // Resolve variables from event metadata
    const metadata = event.metadata || {};
    const variableMapping = hook.config.variableMapping || {};
    const resolvedVars: Record<string, string> = {};

    const variableValues: Record<string, string> = {
      '{{firstName}}': contact[0]?.first_name || '',
      '{{lastName}}': contact[0]?.last_name || '',
      '{{email}}': contact[0]?.email || '',
      '{{phone}}': phone,
      '{{total}}': event.value ? String(event.value) : (metadata.total || '0'),
      '{{currency}}': event.currency || metadata.currency || 'COP',
      '{{orderNumber}}': metadata.order_number || metadata.orderNumber || '',
      '{{productName}}': metadata.items?.[0]?.name || metadata.product_name || '',
      '{{itemsCount}}': String(metadata.items_count || metadata.itemsCount || ''),
      '{{paymentMethod}}': metadata.payment_method || metadata.paymentMethod || '',
      '{{productSku}}': metadata.product_sku || '',
      '{{quantity}}': String(metadata.quantity || ''),
      '{{formName}}': metadata.form_title || metadata.formName || '',
      '{{username}}': metadata.username || '',
      '{{category}}': metadata.category || '',
    };

    for (const [varNum, varKey] of Object.entries(variableMapping)) {
      resolvedVars[varNum] = variableValues[varKey] || varKey || '';
    }

    // Send via Meta Cloud API
    const cleanPhone = phone.startsWith('+') ? phone.slice(1) : phone;
    const components: any[] = [];
    const bodyParams = Object.entries(resolvedVars)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, value]) => ({ type: 'text', text: value }));

    if (bodyParams.length > 0) {
      components.push({ type: 'body', parameters: bodyParams });
    }

    const templateLanguage = hook.config.templateLanguage || 'es';

    const requestBody = {
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'template',
      template: {
        name: hook.config.templateName,
        language: { code: templateLanguage },
        components,
      },
    };

    // Meta cobra la plantilla: consume créditos según su categoría. Sin créditos no se envía.
    const category = await fetchTemplateCategory(inbox, hook.config.templateName!);
    let charged = 0;
    try {
      charged = await this.billing.chargeTemplate(inbox.tenantId, category, event.id);
    } catch (err) {
      this.logger.warn(`[WooHook] WhatsApp no enviado a ${cleanPhone}: ${(err as Error)?.message || err}`);
      return;
    }
    let sent = false;
    try {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/${inbox.phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${inbox.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(
            withMessagingAccount(requestBody, inbox.messagingAccountId),
          ),
        },
      );

      const result = await response.json();

      if (response.ok && result.messages?.[0]?.id) {
        sent = true;
        this.logger.log(`[WooHook] WhatsApp sent to ${cleanPhone}: messageId=${result.messages[0].id}`);

        // Add message to conversation (same as campaigns)
        await this.addMessageToConversation(
          inbox,
          cleanPhone,
          event.recordId,
          contact[0],
          hook.config.templateName!,
          templateLanguage,
          resolvedVars,
          result.messages[0].id,
        );
      } else {
        this.logger.warn(`[WooHook] WhatsApp send failed for ${cleanPhone}:`, result.error || result);
      }
    } catch (error) {
      this.logger.error(`[WooHook] WhatsApp send exception for ${cleanPhone}:`, error);
    } finally {
      // Meta no aceptó la plantilla: no se cobra.
      if (!sent && charged > 0) {
        await this.billing
          .refundTemplate(inbox.tenantId, charged, category, event.id)
          .catch((e) => this.logger.error(`[WooHook] No se pudo devolver el cobro: ${String(e)}`));
      }
    }
  }

  /**
   * Find or create a conversation and insert the outbound template message.
   */
  private async addMessageToConversation(
    inbox: Inbox,
    phone: string,
    recordId: string,
    contact: { first_name?: string; last_name?: string },
    templateName: string,
    languageCode: string,
    resolvedVars: Record<string, string>,
    externalId: string,
  ): Promise<void> {
    try {
      // Find existing conversation for this phone in this inbox
      let conversation = await this.conversationRepo.findOne({
        where: { inboxId: inbox.id, contactId: phone },
      });

      const now = new Date();
      const contactName = [contact?.first_name, contact?.last_name].filter(Boolean).join(' ') || phone;
      const lastMessageText = `📋 ${templateName}`;

      if (!conversation) {
        // Create new conversation
        conversation = await this.conversationRepo.save(
          this.conversationRepo.create({
            inboxId: inbox.id,
            contactId: phone,
            contactName,
            recordId,
            status: 'open',
            lastMessage: lastMessageText,
            lastMessageAt: now,
            lastMessageSource: 'automation',
            unreadCount: 0,
          }),
        );
      } else {
        // Update existing conversation
        await this.conversationRepo.update(conversation.id, {
          lastMessage: lastMessageText,
          lastMessageAt: now,
          lastMessageSource: 'automation',
        });
      }

      // Build rendered content from template variables
      let renderedContent = `[Plantilla: ${templateName}]`;
      // We'll store the variable values as the rendered message
      const varEntries = Object.entries(resolvedVars).sort(([a], [b]) => Number(a) - Number(b));
      if (varEntries.length > 0) {
        // Build a simple representation
        renderedContent = `📋 ${templateName}\n${varEntries.map(([k, v]) => `{{${k}}} = ${v}`).join(', ')}`;
      }

      // Insert message
      await this.messageRepo.insert({
        conversationId: conversation.id,
        direction: 'outbound',
        messageType: 'template',
        content: renderedContent,
        templateName,
        externalId,
        status: 'sent',
        source: 'automation',
      });

      this.logger.log(`[WooHook] Message added to conversation ${conversation.id}`);
    } catch (error) {
      this.logger.warn(`[WooHook] Error adding message to conversation:`, error);
    }
  }

  /**
   * Get all events for a contact (timeline).
   */
  async getByRecord(recordId: string, limit = 50, offset = 0): Promise<{ data: ContactEvent[]; total: number }> {
    // Validate UUID format to prevent DB errors
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(recordId)) {
      return { data: [], total: 0 };
    }

    const [data, total] = await this.contactEventRepo.findAndCount({
      where: { recordId },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
    return { data, total };
  }

  /**
   * Get all events for a tenant.
   */
  async getByTenant(tenantId: string, limit = 50, offset = 0): Promise<{ data: ContactEvent[]; total: number }> {
    const [data, total] = await this.contactEventRepo.findAndCount({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });
    return { data, total };
  }

  async delete(id: string): Promise<void> {
    await this.contactEventRepo.delete(id);
  }
}
