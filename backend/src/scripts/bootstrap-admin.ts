import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { upsertBootstrapAdmin } from '../auth/admin-bootstrap';
import { getMigrationDatabaseUrl } from '../prisma/database-url';

loadEnv({
  path: [resolve(process.cwd(), '../.env'), resolve(process.cwd(), '.env')],
});

async function bootstrapAdmin() {
  const connectionString = getMigrationDatabaseUrl();
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator';
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password || password.length < 12) {
    throw new Error(
      'BOOTSTRAP_ADMIN_EMAIL and a 12+ character BOOTSTRAP_ADMIN_PASSWORD are required',
    );
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await prisma.$transaction((tx) =>
      upsertBootstrapAdmin(tx, { email, fullName, password }),
    );
    console.info(
      'Administrator credentials and personal account synchronized.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

bootstrapAdmin().catch((error: unknown) => {
  console.error('Administrator bootstrap failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
