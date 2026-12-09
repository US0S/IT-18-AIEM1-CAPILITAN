import { Module } from '@nestjs/common';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';
import { WithdrawalapprovalsController } from './withdrawalapprovals.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { XenditModule } from '../xendit/xendit.module';

@Module({
  imports: [PrismaModule, XenditModule],
  controllers: [WithdrawalapprovalsController],
  providers: [WithdrawalapprovalsService],
})
export class WithdrawalapprovalsModule {}
