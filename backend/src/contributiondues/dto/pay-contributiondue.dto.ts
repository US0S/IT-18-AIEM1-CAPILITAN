import { IsInt, Min } from 'class-validator';

export class PayContributiondueDto {
  @IsInt()
  @Min(1)
  accountId!: number;
}
