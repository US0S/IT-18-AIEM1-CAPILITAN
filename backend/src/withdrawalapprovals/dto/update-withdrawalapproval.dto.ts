import { PartialType } from '@nestjs/mapped-types';
import { CreateWithdrawalapprovalDto } from './create-withdrawalapproval.dto';
import { IsIn, IsOptional } from 'class-validator';

export class UpdateWithdrawalapprovalDto extends PartialType(CreateWithdrawalapprovalDto) {
  @IsOptional()
  @IsIn(['approved', 'rejected'])
  decision?: string;
}
