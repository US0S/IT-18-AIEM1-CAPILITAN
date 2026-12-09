import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsString,
  MaxLength,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CashOutDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999999.99)
  amount!: number;

  @IsIn(['PH_GCASH', 'PH_PAYMAYA', 'PH_BDO', 'PH_BPI'])
  channelCode!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/\S/)
  accountHolderName!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9+@._-]{5,100}$/)
  accountNumber!: string;
}
