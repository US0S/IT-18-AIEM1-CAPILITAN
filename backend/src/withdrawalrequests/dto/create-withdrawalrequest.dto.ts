import { IsInt, IsNotEmpty, IsNumber, IsString, Min } from 'class-validator';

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
}
