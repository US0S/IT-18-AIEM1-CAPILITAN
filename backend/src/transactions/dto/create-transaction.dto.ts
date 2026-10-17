import { IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateTransactionDto {
  @IsString()
  @MaxLength(50)
  type!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional()
  @IsIn(['pending', 'success', 'failed'])
  status?: string;

  @IsOptional()
  @IsInt()
  accountId?: number;

  @IsOptional()
  @IsInt()
  withdrawalRequestId?: number;

  @IsOptional()
  @IsInt()
  groupId?: number;

  @IsOptional()
  @IsInt()
  contributionId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  referenceNo?: string;
}
