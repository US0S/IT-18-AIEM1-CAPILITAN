import {
  IsBase64,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateReceiptDto {
  @IsInt()
  @Min(1)
  transactionId!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName!: string;

  @IsIn(['application/pdf', 'image/png', 'image/jpeg'])
  mimeType!: string;

  @IsString()
  @IsBase64()
  contentBase64!: string;
}
