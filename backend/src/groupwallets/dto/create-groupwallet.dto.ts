import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateGroupwalletDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsInt()
  ownerId!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  inviteCode!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  approvalsRequired?: number;
}
