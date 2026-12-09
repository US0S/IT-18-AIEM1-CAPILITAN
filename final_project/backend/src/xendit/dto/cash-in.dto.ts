import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsUrl, Max, Min } from 'class-validator';

export class CashInDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999999.99)
  amount!: number;

  @IsIn(['GCASH', 'GRABPAY', 'PAYMAYA'])
  paymentMethod!: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  successReturnUrl?: string;
}
