import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaModule } from '../media/media.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { Tenant } from '../tenants/tenant.entity';
import { FINANCE_ENTITIES } from './entities/finance.entity';
import { FinanceCatalogService } from './finance-catalog.service';
import { FinanceFxService } from './finance-fx.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinancePaymentsService } from './finance-payments.service';
import { FinanceUnitEconomicsService } from './finance-unit-economics.service';
import { FinanceAccountingService } from './finance-accounting.service';
import { FinanceRecurringService } from './finance-recurring.service';
import { FinanceReportsService } from './finance-reports.service';
import { FinanceController } from './finance.controller';

/**
 * Contabilidad de la plataforma: libro de movimientos, catálogos, recurrentes, períodos, reportes y
 * registro automático de los pagos de las pasarelas (escucha `PaymentProvidersService`, global).
 */
@Module({
  imports: [TypeOrmModule.forFeature([...FINANCE_ENTITIES, Tenant]), MediaModule, SubscriptionsModule],
  controllers: [FinanceController],
  providers: [FinanceCatalogService, FinanceFxService, FinanceLedgerService, FinanceRecurringService, FinanceReportsService, FinancePaymentsService, FinanceUnitEconomicsService, FinanceAccountingService],
  exports: [FinanceLedgerService, FinanceCatalogService],
})
export class FinanceModule {}
