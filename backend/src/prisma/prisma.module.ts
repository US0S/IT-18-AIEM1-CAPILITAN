import { Global, Module } from '@nestjs/common';
import { getPrismaService, PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [{ provide: PrismaService, useFactory: getPrismaService }],
  exports: [PrismaService],
})
export class PrismaModule {}
