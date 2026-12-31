import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillingModule } from '../billing/billing.module';
import { Tenant } from '../tenants/tenant.entity';
import { TrialModule } from '../trial/trial.module';
import { ExchangeRateService } from './exchange-rate.service';
import { MercadoPagoService } from './mercadopago.service';
import { MercadoPagoProvider } from './mercadopago.provider';
import { PlatformSetting } from './platform-setting.entity';
import { SettingsService } from './settings.service';
import { SubscriptionPlan } from './subscription-plan.entity';
import { AdminCreditConfigController, AdminPlansController, MercadoPagoWebhookController, PublicPlansController, TenantCreditsController, TenantSubscriptionController } from './subscriptions.controller';
import { CreditPackage } from './credit-package.entity';
import { CreditPurchase } from './credit-purchase.entity';
import { CreditPackagesService } from './credit-packages.service';
import { AutoRenewal } from './auto-renewal.entity';
import { AutoRenewalService } from './auto-renewal.service';
import { SubscriptionsService } from './subscriptions.service';
import { TenantSubscription } from './tenant-subscription.entity';

/** Planes pagados por cuenta, configuración de precios y cobro con Mercado Pago. */
@Module({
  imports: [TypeOrmModule.forFeature([SubscriptionPlan, TenantSubscription, PlatformSetting, Tenant, CreditPackage, CreditPurchase, AutoRenewal]), BillingModule, TrialModule],
  controllers: [AdminPlansController, PublicPlansController, TenantSubscriptionController, MercadoPagoWebhookController, AdminCreditConfigController, TenantCreditsController],
  providers: [SubscriptionsService, SettingsService, ExchangeRateService, MercadoPagoService, MercadoPagoProvider, CreditPackagesService, AutoRenewalService],
  exports: [SubscriptionsService, SettingsService, ExchangeRateService],
})
export class SubscriptionsModule {}
