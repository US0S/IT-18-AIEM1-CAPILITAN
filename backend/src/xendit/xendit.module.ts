import { Module } from '@nestjs/common';
import { XenditController } from './xendit.controller';
import { WebhooksController } from './webhooks.controller';
import { XenditService } from './xendit.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [XenditController, WebhooksController],
  providers: [XenditService],
  exports: [XenditService],
})
export class XenditModule {}
