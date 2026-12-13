import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { getRuntimeDatabaseUrl } from './database-url';

const globalForPrisma = globalThis as typeof globalThis & {
  __nexusBankPrisma?: PrismaService;
};

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const connectionString = getRuntimeDatabaseUrl();
    const max = process.env.VERCEL
      ? 1
      : Number(process.env.DATABASE_POOL_MAX ?? 10);
    super({
      adapter: new PrismaPg({
        connectionString,
        max,
        connectionTimeoutMillis: 10_000,
      }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

export function getPrismaService(): PrismaService {
  globalForPrisma.__nexusBankPrisma ??= new PrismaService();
  return globalForPrisma.__nexusBankPrisma;
}
