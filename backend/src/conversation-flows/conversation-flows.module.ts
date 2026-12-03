import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConversationFlow } from './conversation-flow.entity';
import { FlowLink } from './flow-link.entity';
import { CustomField } from '../records/custom-field.entity';
import { FlowTimer } from './flow-timer.entity';
import { FlowTimersService } from './flow-timers.service';
import { FlowStart } from './flow-start.entity';
import { FlowStartsService } from './flow-starts.service';
import { Campaign } from '../campaigns/campaign.entity';
import { ConversationFlowsService } from './conversation-flows.service';
import { ConversationFlowsController } from './conversation-flows.controller';
import { ConversationFlowEngine } from './conversation-flow.engine';
import { FlowLinksService } from './flow-links.service';
import { FlowAiService } from './flow-ai.service';
import { FlowLlmService } from './flow-llm.service';
import { BillingModule } from '../billing/billing.module';

/**
 * Flujos conversacionales con botones (tipo SendPulse). No depende de
 * ChatsModule: el motor devuelve mensajes/efectos y ChatsService los envía.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ConversationFlow,
      FlowLink,
      CustomField,
      FlowTimer,
      FlowStart,
      Campaign,
    ]),
    // IA de los nodos Entrada (OpenRouter, créditos y transcripción de audio).
    BillingModule,
  ],
  controllers: [ConversationFlowsController],
  providers: [
    ConversationFlowsService,
    ConversationFlowEngine,
    FlowLinksService,
    FlowAiService,
    FlowLlmService,
    FlowTimersService,
    FlowStartsService,
  ],
  exports: [
    ConversationFlowsService,
    ConversationFlowEngine,
    FlowLinksService,
    FlowTimersService,
    FlowStartsService,
  ],
})
export class ConversationFlowsModule {}
