import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  MaxLength,
  Matches,
  Min,
} from 'class-validator';

export class CreateWithdrawalrequestDto {
  @IsInt()
  groupId!: number;

  @IsInt()
  requestedBy!: number;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  purpose!: string;

  @IsIn(['PH_GCASH', 'PH_PAYMAYA', 'PH_BDO', 'PH_BPI'])
  payoutChannel!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/\S/)
  accountHolderName!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9+@._-]{5,100}$/)
  accountNumber!: string;
}
