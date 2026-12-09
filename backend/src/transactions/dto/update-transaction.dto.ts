import { PartialType } from '@nestjs/mapped-types';
import { CreateTransactionDto } from './create-transaction.dto';
import { IsIn, IsOptional } from 'class-validator';
import { TransactionStatus } from '../../generated/prisma/client';

export class UpdateTransactionDto extends PartialType(CreateTransactionDto) {
  @IsOptional()
  @IsOptional()
  @IsIn([
    TransactionStatus.pending,
    TransactionStatus.success,
    TransactionStatus.failed,
    TransactionStatus.voided,
  ])
  status?: TransactionStatus;
}
