import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsageCost } from './usage-cost.entity';
import { UsageCostsService } from './usage-costs.service';

/** Costo real por uso de servicios externos (IA), atribuido a cada cuenta. Global y sin dependencias. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([UsageCost])],
  providers: [UsageCostsService],
  exports: [UsageCostsService],
})
export class UsageCostsModule {}
