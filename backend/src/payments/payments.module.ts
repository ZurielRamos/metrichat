import { Global, Module } from '@nestjs/common';
import { PaymentProvidersService } from './payment-providers.service';

/** Registro de pasarelas de pago y eventos de pago (global, sin dependencias de otros módulos). */
@Global()
@Module({
  providers: [PaymentProvidersService],
  exports: [PaymentProvidersService],
})
export class PaymentsModule {}
