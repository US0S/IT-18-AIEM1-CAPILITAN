import { IsObject, IsString } from 'class-validator';

export class XenditWebhookDto {
  @IsString()
  event!: string;

  @IsObject()
  data!: Record<string, unknown>;
}
