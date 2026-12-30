import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillingModule } from '../billing/billing.module';
import { Tenant } from '../tenants/tenant.entity';
import { TrialModule } from '../trial/trial.module';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService } from './mercadopago.service';
import { PlatformSetting } from './platform-setting.entity';
import { SettingsService } from './settings.service';
import { SubscriptionPlan } from './subscription-plan.entity';
import { AdminPlansController, MercadoPagoWebhookController, PublicPlansController, TenantSubscriptionController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';
import { TenantSubscription } from './tenant-subscription.entity';

/** Planes pagados por cuenta, configuración de precios y cobro con Mercado Pago. */
@Module({
  imports: [TypeOrmModule.forFeature([SubscriptionPlan, TenantSubscription, PlatformSetting, Tenant]), BillingModule, TrialModule],
  controllers: [AdminPlansController, PublicPlansController, TenantSubscriptionController, MercadoPagoWebhookController],
  providers: [SubscriptionsService, SettingsService, ExchangeRateService, MercadoPagoService],
  exports: [SubscriptionsService, SettingsService],
})
export class SubscriptionsModule {}
