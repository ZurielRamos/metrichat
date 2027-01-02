import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { SuperAdminGuard } from './super-admin.guard';
import { PlatformPermissionGuard } from './platform-permission.guard';
import { PlatformAccessService } from './platform-access.service';
import { Tenant } from '../tenants/tenant.entity';
import { TenantAccessGuard } from './tenant-access.guard';
import { FirebaseAuthService } from './firebase-auth.service';
import { PasswordResetCode } from './password-reset-code.entity';
import { PasswordResetService } from './password-reset.service';
import { UsersModule } from '../users/users.module';
import { MailModule } from '../mail/mail.module';
import { TwoFactorService } from './two-factor/two-factor.service';
import { TwoFactorMethodsService } from './two-factor/two-factor-methods.service';
import { OtpChannelsService } from './two-factor/otp-channels.service';
import { PasskeysService } from './two-factor/passkeys.service';
import { SmsService } from '../campaigns/sms.service';
import { TwoFactorCode, UserMfaMethod } from './two-factor/two-factor.entity';
import { TwoFactorController } from './two-factor/two-factor.controller';
import { TwoFactorLoginController } from './two-factor/two-factor-login.controller';
import { TwoFactorAdminController } from './two-factor/two-factor-admin.controller';

@Module({
  imports: [
    UsersModule,
    MailModule,
    TypeOrmModule.forFeature([PasswordResetCode, Tenant, UserMfaMethod, TwoFactorCode]),
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET', 'stratecast-super-secret-key'),
        signOptions: { expiresIn: '7d' },
      }),
    }),
  ],
  controllers: [AuthController, TwoFactorLoginController, TwoFactorController, TwoFactorAdminController],
  providers: [AuthService, TwoFactorService, TwoFactorMethodsService, OtpChannelsService, PasskeysService, SmsService, JwtStrategy, JwtAuthGuard, SuperAdminGuard, PlatformPermissionGuard, PlatformAccessService, TenantAccessGuard, FirebaseAuthService, PasswordResetService],
  exports: [AuthService, TwoFactorService, JwtAuthGuard, SuperAdminGuard, PlatformPermissionGuard, TenantAccessGuard, PlatformAccessService],
})
export class AuthModule {}
