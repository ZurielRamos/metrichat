import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { UserTenant } from './user-tenant.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { PlatformRolesController } from './platform-roles.controller';

@Module({
  imports: [TypeOrmModule.forFeature([User, UserTenant])],
  controllers: [UsersController, PlatformRolesController],
  providers: [UsersService],
  exports: [UsersService, TypeOrmModule],
})
export class UsersModule {}
