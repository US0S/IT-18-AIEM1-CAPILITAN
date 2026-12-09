import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { hashPassword } from '../auth/password';

loadEnv({
  path: [resolve(process.cwd(), '../.env'), resolve(process.cwd(), '.env')],
});

async function bootstrapAdmin() {
  const connectionString = process.env.DATABASE_URL;
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator';
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!connectionString || !email || !password || password.length < 12) {
    throw new Error(
      'DATABASE_URL, BOOTSTRAP_ADMIN_EMAIL, and a 12+ character BOOTSTRAP_ADMIN_PASSWORD are required',
    );
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const activeAdmin = await prisma.user.count({ where: { role: 'admin', isActive: true } });
    if (activeAdmin > 0) {
      throw new Error('An active administrator already exists');
    }
    const user = await prisma.user.create({
      data: {
        fullName,
        email,
        passwordHash: await hashPassword(password),
        role: 'admin',
      },
      select: { id: true, email: true, role: true },
    });
    console.info(`Bootstrapped administrator "${user.email}" (${user.id}).`);
  } finally {
    await prisma.$disconnect();
  }
}

bootstrapAdmin().catch((error: unknown) => {
  console.error('Administrator bootstrap failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
