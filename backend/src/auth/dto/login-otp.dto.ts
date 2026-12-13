import { IsEmail, IsNotEmpty, IsString, Length, MaxLength } from 'class-validator';

export class LoginOtpDto {
  @IsEmail()
  @MaxLength(100)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  password!: string;
}

export class VerifyLoginOtpDto extends LoginOtpDto {
  @IsString()
  @Length(6, 6)
  otp!: string;
}
