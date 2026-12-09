import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { Public } from '../auth/public.decorator';
import { XenditWebhookDto } from './dto/xendit-webhook.dto';
import { XenditService } from './xendit.service';

@Controller('webhooks/xendit')
export class WebhooksController {
  constructor(private readonly xenditService: XenditService) {}

  @Public()
  @Post()
  @HttpCode(200)
  async handle(
    @Body() input: XenditWebhookDto,
    @Headers('x-callback-token') callbackToken: string | undefined,
  ) {
    return await this.xenditService.handleWebhook(input, callbackToken);
  }
}
