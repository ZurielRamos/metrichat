import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailDomainConfig, DomainStatus } from './email-domain.entity';
import { MailgunService } from './mailgun.service';
import { Inbox } from '../chats/inbox.entity';

@Injectable()
export class EmailDomainService {
  constructor(
    @InjectRepository(EmailDomainConfig)
    private readonly repo: Repository<EmailDomainConfig>,
    private readonly mailgunService: MailgunService,
    @InjectRepository(Inbox)
    private readonly inboxRepo: Repository<Inbox>,
  ) {}

  /**
   * El canal de email está activo solo mientras su dominio esté verificado:
   * se activa al verificar y se desactiva si el dominio cambia o deja de verificar.
   */
  private async setInboxActive(inboxId: string, active: boolean): Promise<void> {
    await this.inboxRepo.update({ id: inboxId }, { status: active ? 'connected' : 'disconnected' });
  }

  async findByTenant(tenantId: string): Promise<EmailDomainConfig[]> {
    return this.repo.find({ where: { tenantId } });
  }

  async findByInbox(inboxId: string): Promise<EmailDomainConfig | null> {
    return this.repo.findOne({ where: { inboxId } });
  }

  async upsert(
    inboxId: string,
    tenantId: string,
    data: { fromEmail: string; fromName: string; provider?: string },
  ): Promise<EmailDomainConfig> {
    const domain = data.fromEmail.split('@')[1];
    if (!domain) {
      throw new BadRequestException('Email inválido');
    }

    const provider = data.provider || 'mailgun';

    // If Mailgun, validate/create domain BEFORE saving to DB
    if (provider === 'mailgun' && this.mailgunService.isConfigured()) {
      try {
        const result = await this.mailgunService.addDomain(domain);
        if (!result) {
          throw new BadRequestException('No se pudo configurar el dominio en Mailgun.');
        }
      } catch (err: any) {
        if (err instanceof BadRequestException) throw err;
        throw new BadRequestException(err.message || 'Error al configurar dominio en Mailgun');
      }
    }

    let config = await this.repo.findOne({ where: { inboxId } });

    // If Mailgun provider, validate domain in Mailgun BEFORE saving
    if (provider === 'mailgun' && this.mailgunService.isConfigured()) {
      const result = await this.mailgunService.addDomain(domain);
      if (!result) {
        throw new BadRequestException(
          `El dominio "${domain}" ya está registrado en otra cuenta de Mailgun y no es accesible. ` +
          `Usa un subdominio como mail.${domain} o email.${domain}.`
        );
      }
    }

    if (config) {
      config.fromEmail = data.fromEmail;
      config.fromName = data.fromName;
      config.provider = provider;
      if (config.domain !== domain) {
        config.domain = domain;
        config.domainStatus = DomainStatus.PENDING;
        config.verifiedAt = null;
        await this.setInboxActive(inboxId, false);
      }
    } else {
      config = this.repo.create({
        tenantId,
        inboxId,
        fromEmail: data.fromEmail,
        fromName: data.fromName,
        domain,
        provider,
        domainStatus: DomainStatus.PENDING,
      });
    }

    const saved = await this.repo.save(config);

    return saved;
  }

  /**
   * Retorna los registros DNS que el tenant debe configurar.
   * Los registros son los de Mailgun, el único proveedor de email.
   */
  async getDnsRecords(
    domain: string,
    provider?: string,
  ): Promise<{ type: string; name: string; value: string; purpose: string; valid?: boolean }[]> {
    return this.getMailgunDnsRecords(domain);
  }

  private async getMailgunDnsRecords(
    domain: string,
  ): Promise<{ type: string; name: string; value: string; purpose: string; valid?: boolean }[]> {
    // Get actual DNS records from Mailgun API
    const records = await this.mailgunService.getDnsRecords(domain);
    if (records.length > 0) {
      return records.map((r) => ({
        type: r.type,
        name: r.name,
        value: r.value,
        purpose: r.purpose,
        valid: r.valid,
      }));
    }

    // Fallback: generic Mailgun DNS records
    return [
      {
        type: 'TXT',
        name: domain,
        value: 'v=spf1 include:mailgun.org ~all',
        purpose: 'SPF — Autoriza a Mailgun a enviar en nombre del dominio',
      },
      {
        type: 'TXT',
        name: `mailo._domainkey.${domain}`,
        value: '(proporcionado por Mailgun al agregar el dominio)',
        purpose: 'DKIM — Firma digital para verificar autenticidad del email',
      },
      {
        type: 'CNAME',
        name: `email.${domain}`,
        value: 'mailgun.org',
        purpose: 'Tracking — Para seguimiento de aperturas y clicks',
      },
    ];
  }

  /**
   * Verifica los registros DNS del dominio del tenant.
   * Usa la API de Mailgun.
   */
  async verifyDomain(inboxId: string): Promise<{
    verified: boolean;
    results: { record: string; status: 'ok' | 'missing' | 'error'; detail?: string }[];
  }> {
    const config = await this.repo.findOne({ where: { inboxId } });
    if (!config) throw new NotFoundException('No hay configuración de email para esta bandeja');

    return this.verifyMailgunDomain(config);
  }

  private async verifyMailgunDomain(config: EmailDomainConfig): Promise<{
    verified: boolean;
    results: { record: string; status: 'ok' | 'missing' | 'error'; detail?: string }[];
  }> {
    const { verified, records } = await this.mailgunService.verifyDomain(config.domain);

    const results: { record: string; status: 'ok' | 'missing' | 'error'; detail?: string }[] = records.map((r) => ({
      record: r.purpose || r.type,
      status: r.valid ? ('ok' as const) : ('missing' as const),
      detail: r.valid ? undefined : `${r.name} → ${r.value}`,
    }));

    // If no records returned from API, add a generic status
    if (results.length === 0) {
      results.push({
        record: 'Verificación',
        status: 'error' as const,
        detail: 'No se pudo obtener información del dominio en Mailgun',
      });
    }

    config.domainStatus = verified ? DomainStatus.VERIFIED : DomainStatus.FAILED;
    if (verified) config.verifiedAt = new Date();
    await this.repo.save(config);

    await this.setInboxActive(config.inboxId, verified);
    return { verified, results };
  }
}
