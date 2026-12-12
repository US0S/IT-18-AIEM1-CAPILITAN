import { IsNotEmpty, IsString, Length } from 'class-validator';

export class SavingsUnlockOtpDto {
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class SavingsUnlockVerifyDto {
  @IsString()
  @Length(6, 6)
  otp!: string;
}
