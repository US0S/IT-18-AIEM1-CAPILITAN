import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class DeactivateSelfDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  currentPassword!: string;
}
