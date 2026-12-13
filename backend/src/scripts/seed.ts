import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { hashPassword } from '../auth/password';
import { getMigrationDatabaseUrl } from '../prisma/database-url';

loadEnv({
  path: [resolve(process.cwd(), '../.env'), resolve(process.cwd(), '.env')],
});

async function seed() {
  const connectionString = getMigrationDatabaseUrl();
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (!password || password.length < 12) {
    throw new Error('A 12+ character SEED_DEFAULT_PASSWORD is required');
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const user = await prisma.user.upsert({
      where: { email: 'member@example.com' },
      update: { passwordHash: await hashPassword(password), isActive: true },
      create: {
        fullName: 'Sample Member',
        email: 'member@example.com',
        passwordHash: await hashPassword(password),
      },
    });
    await prisma.account.upsert({
      where: { accountNumber: 'DEV-ACCOUNT-001' },
      update: {},
      create: { userId: user.id, accountNumber: 'DEV-ACCOUNT-001' },
    });
    console.info(`Seeded sample user ${user.email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
