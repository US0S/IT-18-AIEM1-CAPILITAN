import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateGroupmemberDto {
  @ValidateIf((input) => !input.inviteCode)
  @IsInt()
  groupId?: number;

  @ValidateIf((input) => !input.inviteCode)
  @IsInt()
  userId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  role?: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  inviteCode?: string;
}
