import { IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateGroupmemberDto {
  @IsInt()
  groupId!: number;

  @IsInt()
  userId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  role?: string;
}
