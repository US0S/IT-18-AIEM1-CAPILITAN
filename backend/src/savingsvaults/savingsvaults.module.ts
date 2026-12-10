import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SavingsvaultsController } from './savingsvaults.controller';
import { SavingsvaultsService } from './savingsvaults.service';

@Module({
  imports: [PrismaModule],
  controllers: [SavingsvaultsController],
  providers: [SavingsvaultsService],
})
export class SavingsvaultsModule {}
