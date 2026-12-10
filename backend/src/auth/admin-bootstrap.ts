import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { hashPassword } from './password';

export async function ensureBootstrapAdminAccount(
  tx: Prisma.TransactionClient,
  userId: number,
) {
  const account = await tx.account.findFirst({
    where: { userId, status: 'active' },
    select: { id: true },
  });
  if (account) return;

  await tx.account.create({
    data: {
      userId,
      accountNumber: `NB-${randomUUID()}`,
      status: 'active',
    },
  });
}

export async function upsertBootstrapAdmin(
  tx: Prisma.TransactionClient,
  input: { email: string; fullName: string; password: string },
) {
  const fullName = input.fullName.trim() || 'Administrator';
  const [firstName, ...lastNameParts] = fullName.split(/\s+/);
  const lastName = lastNameParts.join(' ') || 'Admin';
  const passwordHash = await hashPassword(input.password);
  const user = await tx.user.upsert({
    where: { email: input.email },
    update: {
      fullName,
      firstName,
      lastName,
      nickname: fullName,
      passwordHash,
      role: 'admin',
      isActive: true,
    },
    create: {
      fullName,
      firstName,
      lastName,
      nickname: fullName,
      email: input.email,
      passwordHash,
      role: 'admin',
      isActive: true,
    },
    select: { id: true, email: true, role: true },
  });
  await ensureBootstrapAdminAccount(tx, user.id);
  return user;
}
