import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';

type AuditTransaction = Pick<
  Prisma.TransactionClient,
  '$executeRaw' | 'auditLog'
>;

export type AuditEntry = {
  userId: number;
  action: string;
  entityType: string;
  entityId: number;
  details: Prisma.InputJsonObject;
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, item]) => [key, canonicalize(item)]),
  );
}

export function auditEntryHash(entry: AuditEntry, previousHash: string | null) {
  const canonical = JSON.stringify(canonicalize({ ...entry, previousHash }));
  return createHash('sha256').update(canonical).digest('hex');
}

export async function appendAuditEntry(
  tx: AuditTransaction,
  entry: AuditEntry,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(7281, 1)`;
  const previous = await tx.auditLog.findFirst({
    where: { hash: { not: null } },
    orderBy: { id: 'desc' },
    select: { hash: true },
  });
  const previousHash = previous?.hash ?? null;
  const hash = auditEntryHash(entry, previousHash);
  return tx.auditLog.create({
    data: { ...entry, previousHash, hash },
  });
}
