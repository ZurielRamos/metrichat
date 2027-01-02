import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/user.entity';
import { UserTenant } from '../users/user-tenant.entity';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { PeopleController, TeamController } from './people.controller';
import { PeopleService } from './people.service';

@Module({
  imports: [TypeOrmModule.forFeature([User, UserTenant]), AuthModule, MailModule],
  controllers: [PeopleController, TeamController],
  providers: [PeopleService],
})
export class PeopleModule {}
