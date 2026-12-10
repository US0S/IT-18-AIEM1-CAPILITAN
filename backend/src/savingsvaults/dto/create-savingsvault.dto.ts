import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateSavingsvaultDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}
