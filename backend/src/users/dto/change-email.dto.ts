import { IsEmail, IsString, Length, MaxLength } from 'class-validator';

export class RequestEmailChangeDto {
  @IsString()
  @MaxLength(256)
  currentPassword!: string;

  @IsEmail()
  @MaxLength(100)
  newEmail!: string;
}

export class ConfirmEmailChangeDto extends RequestEmailChangeDto {
  @IsString()
  @Length(6, 6)
  otp!: string;
}
