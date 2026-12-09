import { Module } from '@nestjs/common';
import { GroupmembersService } from './groupmembers.service';
import { GroupmembersController } from './groupmembers.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [GroupmembersController],
  providers: [GroupmembersService],
})
export class GroupmembersModule {}
