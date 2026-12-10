import { IsInt, IsNumber, Min } from 'class-validator';

export class VaultAmountDto {
  @IsInt()
  @Min(1)
  accountId!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;
}
