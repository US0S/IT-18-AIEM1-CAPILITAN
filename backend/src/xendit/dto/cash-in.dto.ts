import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class CashInDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999999.99)
  amount!: number;

  @IsOptional()
  @IsIn(['GCASH', 'PAYMAYA', 'QRPH', 'ALL'])
  paymentMethod?: string;
}
