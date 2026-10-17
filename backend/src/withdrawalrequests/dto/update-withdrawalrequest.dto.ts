import { PartialType } from '@nestjs/mapped-types';
import { CreateWithdrawalrequestDto } from './create-withdrawalrequest.dto';
import { IsIn, IsOptional } from 'class-validator';

export class UpdateWithdrawalrequestDto extends PartialType(CreateWithdrawalrequestDto) {
  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected'])
  status?: string;
}
