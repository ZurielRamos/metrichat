import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { installPlatformMembershipTrigger } from '../common/platform-membership';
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
export class UsersModule implements OnModuleInit {
  constructor(private readonly dataSource: DataSource) {}

  /** Garantía en la BD: el equipo de la plataforma no puede tener membresías (ver common/platform-membership). */
  async onModuleInit() {
    try {
      await installPlatformMembershipTrigger(this.dataSource);
    } catch (error) {
      new Logger('UsersModule').warn(`No se pudo instalar el trigger de membresías de plataforma: ${(error as Error).message}`);
    }
  }
}
