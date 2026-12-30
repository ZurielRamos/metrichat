import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { Inbox } from '../chats/inbox.entity';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { TenantTrial } from './tenant-trial.entity';
import { TrialService } from './trial.service';
import { TrialController, TrialsAdminController } from './trial.controller';

@Module({
  imports: [TypeOrmModule.forFeature([TenantTrial, Tenant, Inbox]), BillingModule, AuthModule],
  controllers: [TrialController, TrialsAdminController],
  providers: [TrialService],
  exports: [TrialService],
})
export class TrialModule {}
