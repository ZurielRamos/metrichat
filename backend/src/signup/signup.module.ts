import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tenant } from '../tenants/tenant.entity';
import { User } from '../users/user.entity';
import { UserTenant } from '../users/user-tenant.entity';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { TenantsModule } from '../tenants/tenants.module';
import { TrialModule } from '../trial/trial.module';
import { SignupRequest } from './signup-request.entity';
import { SignupService } from './signup.service';
import { SignupController } from './signup.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([SignupRequest, User, UserTenant, Tenant]),
    AuthModule,
    MailModule,
    TenantsModule,
    TrialModule,
  ],
  controllers: [SignupController],
  providers: [SignupService],
})
export class SignupModule {}
