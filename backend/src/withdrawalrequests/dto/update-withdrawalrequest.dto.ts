import { PartialType } from '@nestjs/mapped-types';
import { CreateWithdrawalrequestDto } from './create-withdrawalrequest.dto';
import { IsIn, IsOptional } from 'class-validator';
import { WithdrawalRequestStatus } from '../../generated/prisma/client';

export class UpdateWithdrawalrequestDto extends PartialType(
  CreateWithdrawalrequestDto,
) {
  @IsOptional()
  @IsIn([
    WithdrawalRequestStatus.pending,
    WithdrawalRequestStatus.approved,
    WithdrawalRequestStatus.rejected,
  ])
  status?: WithdrawalRequestStatus;
}
