import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { In, IsNull, LessThan, Repository } from 'typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { Inbox } from '../chats/inbox.entity';
import { BillingService } from '../billing/billing.service';
import { PlanType } from '../billing/entities';
import type { CreatePlanDto } from '../billing/dto';
import { TenantTrial } from './tenant-trial.entity';
import { readTrialConfig, type TrialConfig } from './trial.config';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Estados de un canal que cuentan como "conectado" para arrancar el reloj de la prueba. */
const CONNECTED_INBOX_STATUSES = ['active', 'connected'];

export const addDays = (from: Date, days: number): Date => new Date(from.getTime() + days * DAY_MS);

export interface TrialProfile {
  companyName: string;
  teamSize: string;
  role: string;
  website: string | null;
  phone: string;
  source: Record<string, string> | null;
}

export interface TrialStatus {
  /** false = cuenta normal, sin prueba: el resto de campos no aplica. */
  isTrial: boolean;
  /** 'trial' en curso, 'expired' vencida o 'active' (cuenta normal o ya convertida). */
  planStatus: 'trial' | 'expired' | 'active';
  /** waiting_channel: aún no conecta un canal (los días no corren) | running | ended */
  clock: 'waiting_channel' | 'running' | 'ended' | null;
  startedAt: string | null;
  activatedAt: string | null;
  endsAt: string | null;
  daysLeft: number;
  creditsAvailable: number;
  creditsGranted: number;
  limits: { maxAgents: number; maxCampaignRecipients: number; blockedChannels: string[] };
}

@Injectable()
export class TrialService {
  private readonly logger = new Logger(TrialService.name);
  private readonly cfg: TrialConfig;

  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    @InjectRepository(TenantTrial) private readonly trials: Repository<TenantTrial>,
    @InjectRepository(Inbox) private readonly inboxes: Repository<Inbox>,
    private readonly billing: BillingService,
    config: ConfigService,
  ) {
    this.cfg = readTrialConfig(config);
  }

  get config(): TrialConfig {
    return this.cfg;
  }

  /** ¿Ya existe una prueba con ese WhatsApp? Un número = una sola prueba. */
  async phoneInUse(e164: string): Promise<boolean> {
    return this.trials.exists({ where: { phone: e164 } });
  }

  /**
   * Convierte una cuenta recién creada en una cuenta de prueba: plan prepago sin renovación,
   * saldo inicial único, usuarios limitados y módulos básicos. Los días aún no corren: arrancan
   * cuando conecte su primer canal; mientras tanto tiene `connectWindowDays` para hacerlo.
   */
  async begin(params: { tenantId: string; ownerUserId: string; profile: TrialProfile }): Promise<TenantTrial> {
    const { tenantId, ownerUserId, profile } = params;
    const now = new Date();
    const endsAt = addDays(now, this.cfg.connectWindowDays);

    await this.billing.createPlan(tenantId, { type: PlanType.PREPAID, rollover: false } as CreatePlanDto);
    await this.billing.grantTrialCredits(tenantId, this.cfg.credits);

    const trial = await this.trials.save(
      this.trials.create({
        tenantId,
        ownerUserId,
        startedAt: now,
        activatedAt: null,
        endsAt,
        creditsGranted: this.cfg.credits,
        companyName: profile.companyName,
        teamSize: profile.teamSize,
        ownerRole: profile.role,
        website: profile.website,
        phone: profile.phone,
        phoneVerified: false,
        source: profile.source,
        expiredAt: null,
        convertedAt: null,
      }),
    );

    await this.tenants.update(tenantId, {
      planStatus: 'trial',
      trialEndsAt: endsAt,
      maxAgents: this.cfg.maxAgents,
    });
    this.logger.log(`Prueba iniciada para la cuenta ${tenantId} (${this.cfg.credits} créditos)`);
    return trial;
  }

  /**
   * Arranca el reloj de la prueba cuando la cuenta conecta su primer canal. Se llama al consultar
   * el estado y desde el cron horario, así no hace falta tocar el código de canales.
   */
  async syncActivation(tenantId: string): Promise<void> {
    const trial = await this.trials.findOne({
      where: { tenantId, activatedAt: IsNull(), expiredAt: IsNull(), convertedAt: IsNull() },
    });
    if (!trial) return;

    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant || tenant.planStatus !== 'trial') return;
    if (tenant.trialEndsAt && tenant.trialEndsAt.getTime() < Date.now()) return; // La ventana ya venció.

    const connected = await this.inboxes.count({ where: { tenantId, status: In(CONNECTED_INBOX_STATUSES) } });
    if (connected === 0) return;

    const now = new Date();
    const endsAt = addDays(now, this.cfg.days);
    trial.activatedAt = now;
    trial.endsAt = endsAt;
    await this.trials.save(trial);
    await this.tenants.update({ id: tenantId, planStatus: 'trial' }, { trialEndsAt: endsAt });
    this.logger.log(`Prueba activada para la cuenta ${tenantId}: vence ${endsAt.toISOString()}`);
  }

  async getStatus(tenantId: string): Promise<TrialStatus> {
    await this.syncActivation(tenantId);
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Cuenta no encontrada');
    const trial = await this.trials.findOne({ where: { tenantId } });

    const limits = {
      maxAgents: this.cfg.maxAgents,
      maxCampaignRecipients: this.cfg.maxCampaignRecipients,
      blockedChannels: this.cfg.blockedChannels,
    };
    // Sin prueba, o ya pasó a un plan pagado: el estado es el del plan (activo o vencido).
    if (!trial || trial.convertedAt || tenant.planStatus === 'active') {
      return {
        isTrial: false, planStatus: tenant.planStatus === 'expired' ? 'expired' : 'active', clock: null, startedAt: null, activatedAt: null, endsAt: null,
        daysLeft: 0, creditsAvailable: 0, creditsGranted: 0, limits,
      };
    }

    const endsAt = tenant.trialEndsAt ?? trial.endsAt;
    const ended = tenant.planStatus === 'expired' || endsAt.getTime() < Date.now();
    const balance = await this.billing.getBalance(tenantId);
    return {
      isTrial: true,
      planStatus: ended ? 'expired' : 'trial',
      clock: ended ? 'ended' : trial.activatedAt ? 'running' : 'waiting_channel',
      startedAt: trial.startedAt.toISOString(),
      activatedAt: trial.activatedAt?.toISOString() ?? null,
      endsAt: endsAt.toISOString(),
      daysLeft: ended ? 0 : Math.max(0, Math.ceil((endsAt.getTime() - Date.now()) / DAY_MS)),
      creditsAvailable: ended ? 0 : balance.available,
      creditsGranted: trial.creditsGranted,
      limits,
    };
  }

  /**
   * Límites de una campaña durante la prueba: canales que cuestan dinero real por envío
   * bloqueados y un tope de destinatarios. Las cuentas normales no tienen restricción.
   */
  async assertCampaignAllowed(tenantId: string, channel: string | null | undefined, recipients: number): Promise<void> {
    const tenant = await this.tenants.findOne({ where: { id: tenantId }, select: { id: true, planStatus: true } });
    if (!tenant || tenant.planStatus === 'active') return;
    if (tenant.planStatus === 'expired') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'TRIAL_EXPIRED',
        message: 'Tu prueba gratis terminó. Elige un plan para seguir enviando campañas.',
      });
    }
    const ch = String(channel ?? '').toLowerCase();
    if (this.cfg.blockedChannels.includes(ch)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'TRIAL_LIMIT',
        message: 'Este canal no está disponible en la prueba gratis. Elige un plan o escríbenos para activarlo.',
      });
    }
    if (recipients > this.cfg.maxCampaignRecipients) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'TRIAL_LIMIT',
        message: `En la prueba gratis puedes enviar una campaña a ${this.cfg.maxCampaignRecipients} contactos como máximo. Elige un plan para enviar a toda tu audiencia.`,
      });
    }
  }

  // ─── Operación (superadmin) ──────────────────────────────

  /** Regala tiempo (y opcionalmente créditos) a una prueba, incluso vencida. */
  async extend(tenantId: string, days: number, credits = 0): Promise<TrialStatus> {
    if (!Number.isInteger(days) || days < 0 || days > 60) throw new BadRequestException('Los días deben ser un entero entre 0 y 60');
    if (!Number.isInteger(credits) || credits < 0 || credits > 100000) throw new BadRequestException('Créditos inválidos');
    if (days === 0 && credits === 0) throw new BadRequestException('Agrega días, créditos o ambos');
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    const trial = await this.trials.findOne({ where: { tenantId } });
    if (!tenant || !trial) throw new NotFoundException('Esta cuenta no tiene una prueba gratis');
    if (tenant.planStatus === 'active') throw new BadRequestException('La cuenta ya tiene un plan activo');
    const ended = tenant.planStatus === 'expired' || (tenant.trialEndsAt?.getTime() ?? 0) < Date.now();
    if (ended && days === 0) throw new BadRequestException('La prueba ya venció: agrega días para reactivarla');
    if (days > 0) {
      // Una prueba ya vencida cuenta desde ahora; una en curso suma sobre su fecha de fin.
      const base = ended ? Date.now() : Math.max(Date.now(), tenant.trialEndsAt?.getTime() ?? 0);
      const endsAt = new Date(base + days * DAY_MS);
      await this.tenants.update(tenantId, { planStatus: 'trial', trialEndsAt: endsAt });
      trial.endsAt = endsAt;
      trial.expiredAt = null;
      await this.trials.save(trial);
    }
    if (credits > 0) {
      await this.billing.recharge(tenantId, { amount: credits, typeKey: 'trial', description: `Extensión de la prueba: +${credits} créditos` });
    }
    return this.getStatus(tenantId);
  }

  /**
   * Pone en prueba una cuenta que ya existía. A diferencia del registro, los días corren desde
   * ya (no esperan a que conecte un canal). Su saldo queda en exactamente los créditos de una
   * prueba normal, y recibe el límite de usuarios de la prueba: los miembros que ya tiene se
   * conservan, solo no puede invitar más.
   */
  async startForExisting(tenantId: string, days = this.cfg.days): Promise<TrialStatus> {
    if (!Number.isInteger(days) || days < 1 || days > 60) throw new BadRequestException('Los días deben ser un entero entre 1 y 60');
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Cuenta no encontrada');
    if (await this.trials.exists({ where: { tenantId } })) {
      throw new BadRequestException('Esta cuenta ya tuvo una prueba gratis. Usa "Extender prueba".');
    }
    // Dueño de la prueba: el propietario o, si no hay, el primer miembro activo.
    const [owner] = await this.tenants.manager.query(
      `SELECT user_id FROM user_tenants WHERE tenant_id = $1 AND status = 'active'
       ORDER BY (role = 'owner') DESC, created_at ASC LIMIT 1`,
      [tenantId],
    );
    if (!owner?.user_id) throw new BadRequestException('La cuenta no tiene miembros activos');

    const now = new Date();
    const endsAt = addDays(now, days);
    await this.billing.createPlan(tenantId, { type: PlanType.PREPAID, monthlyCredits: 0, rollover: false } as CreatePlanDto);
    await this.billing.setTrialCredits(tenantId, this.cfg.credits);
    await this.trials.save(
      this.trials.create({
        tenantId,
        ownerUserId: owner.user_id,
        startedAt: now,
        activatedAt: now,
        endsAt,
        creditsGranted: this.cfg.credits,
        companyName: tenant.name.slice(0, 100),
        teamSize: '',
        ownerRole: 'owner',
        website: null,
        phone: '',
        phoneVerified: false,
        source: { origin: 'existing_account' },
        expiredAt: null,
        convertedAt: null,
      }),
    );
    await this.tenants.update(tenantId, { planStatus: 'trial', trialEndsAt: endsAt, maxAgents: this.cfg.maxAgents });
    this.logger.log(`Prueba iniciada para la cuenta existente ${tenantId}: vence ${endsAt.toISOString()}`);
    return this.getStatus(tenantId);
  }

  /**
   * Pone en prueba todas las cuentas que nunca tuvieron una, incluidas las de desarrollo.
   * Devuelve qué pasó con cada una.
   */
  async startForAllExisting(days = this.cfg.days, includeDev = true) {
    const candidates = await this.tenants.find({ where: { planStatus: 'active', isActive: true } });
    const started: string[] = [];
    const skipped: Array<{ tenantId: string; name: string; reason: string }> = [];
    for (const t of candidates) {
      if (t.isDev && !includeDev) {
        skipped.push({ tenantId: t.id, name: t.name, reason: 'Cuenta de desarrollo' });
        continue;
      }
      try {
        await this.startForExisting(t.id, days);
        started.push(t.name);
      } catch (err) {
        skipped.push({ tenantId: t.id, name: t.name, reason: (err as Error).message });
      }
    }
    return { started, skipped };
  }

  /** La cuenta contrató un plan: sale de la prueba y se levantan todos los límites. */
  async convert(tenantId: string): Promise<TrialStatus> {
    const tenant = await this.tenants.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Cuenta no encontrada');
    await this.tenants.update(tenantId, { planStatus: 'active', trialEndsAt: null });
    await this.trials.update({ tenantId }, { convertedAt: new Date(), expiredAt: null });
    return this.getStatus(tenantId);
  }

  // ─── Cron ────────────────────────────────────────────────

  /** Cada hora: arranca los relojes pendientes y vence las pruebas cuya fecha pasó. */
  @Cron(CronExpression.EVERY_HOUR, { name: 'trial-maintenance' })
  async processTrials(): Promise<void> {
    const waiting = await this.trials.find({ where: { activatedAt: IsNull(), expiredAt: IsNull(), convertedAt: IsNull() } });
    for (const t of waiting) {
      try {
        await this.syncActivation(t.tenantId);
      } catch (err) {
        this.logger.error(`No se pudo sincronizar la activación de ${t.tenantId}: ${(err as Error).message}`);
      }
    }

    const due = await this.tenants.find({ where: { planStatus: 'trial', trialEndsAt: LessThan(new Date()) } });
    for (const tenant of due) {
      try {
        await this.expire(tenant.id);
      } catch (err) {
        this.logger.error(`No se pudo vencer la prueba de ${tenant.id}: ${(err as Error).message}`);
      }
    }
    if (due.length) this.logger.log(`Pruebas vencidas hoy: ${due.length}`);
  }

  async expire(tenantId: string): Promise<void> {
    await this.tenants.update({ id: tenantId, planStatus: 'trial' }, { planStatus: 'expired' });
    await this.trials.update({ tenantId }, { expiredAt: new Date() });
    await this.billing.expireTrialCredits(tenantId);
  }
}
