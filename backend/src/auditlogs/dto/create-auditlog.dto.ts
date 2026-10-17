import { IsInt, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateAuditlogDto {
  @IsInt()
  userId!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  action!: string;

  @IsString()
  @MaxLength(50)
  entityType!: string;

  @IsInt()
  entityId!: number;
}
