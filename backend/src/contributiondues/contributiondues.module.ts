import { Module } from '@nestjs/common';
import { ContributionduesService } from './contributiondues.service';
import { ContributionduesController } from './contributiondues.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ContributionduesController],
  providers: [ContributionduesService],
})
export class ContributionduesModule {}
