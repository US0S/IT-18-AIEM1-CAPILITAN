import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { AccountsController } from './accounts.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { XenditModule } from '../xendit/xendit.module';

@Module({
  imports: [PrismaModule, XenditModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
