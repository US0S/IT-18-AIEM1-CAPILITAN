import { Module } from '@nestjs/common';
import { GroupwalletsService } from './groupwallets.service';
import { GroupwalletsController } from './groupwallets.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [GroupwalletsController],
  providers: [GroupwalletsService],
})
export class GroupwalletsModule {}
