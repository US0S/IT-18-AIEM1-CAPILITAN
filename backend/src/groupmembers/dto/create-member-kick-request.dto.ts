import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateMemberKickRequestDto {
  @IsInt()
  @Min(1)
  targetUserId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
