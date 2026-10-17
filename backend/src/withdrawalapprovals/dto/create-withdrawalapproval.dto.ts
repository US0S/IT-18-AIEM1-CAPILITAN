import { IsIn, IsInt } from 'class-validator';

export class CreateWithdrawalapprovalDto {
  @IsInt()
  requestId!: number;

  @IsInt()
  approverId!: number;

  @IsIn(['approved', 'rejected'])
  decision!: string;
}
