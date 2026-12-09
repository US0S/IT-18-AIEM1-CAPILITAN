import { Module } from '@nestjs/common';
import { WithdrawalrequestsService } from './withdrawalrequests.service';
import { WithdrawalrequestsController } from './withdrawalrequests.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [WithdrawalrequestsController],
  providers: [WithdrawalrequestsService],
})
export class WithdrawalrequestsModule {}
