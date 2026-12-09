import { Module } from '@nestjs/common';
import { XenditController } from './xendit.controller';
import { WebhooksController } from './webhooks.controller';
import { XenditService } from './xendit.service';

@Module({
  controllers: [XenditController, WebhooksController],
  providers: [XenditService],
  exports: [XenditService],
})
export class XenditModule {}
