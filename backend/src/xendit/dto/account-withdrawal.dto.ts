import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class AccountWithdrawalDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999999.99)
  amount!: number;

  @IsIn(['PH_GCASH', 'PH_PAYMAYA', 'PH_BDO', 'PH_BPI'])
  channelCode!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/\S/)
  accountHolderName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9+@._-]{5,100}$/)
  accountNumber?: string;

  @IsOptional()
  @IsIn(['NEXUS_ACCOUNT', 'EXTERNAL'])
  destinationType?: 'NEXUS_ACCOUNT' | 'EXTERNAL';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  recipientIdentifier?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  channel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  note?: string;
}

export class ConfirmAccountWithdrawalDto extends AccountWithdrawalDto {
  @IsString()
  @Matches(/^\d{6}$/)
  otp!: string;
}
