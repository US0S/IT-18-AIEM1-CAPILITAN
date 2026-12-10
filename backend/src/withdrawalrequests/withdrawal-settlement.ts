import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { effectiveApprovalsRequired } from '../groupwallets/group-approvals';

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export async function reconcileGroupWithdrawal(
  tx: Prisma.TransactionClient,
  requestId: number,
  actorId: number,
): Promise<WithdrawalStatus> {
  const initialRequest = await tx.withdrawalRequest.findUnique({
    where: { id: requestId },
    select: { groupId: true },
  });
  if (!initialRequest) throw new NotFoundException('Withdrawal request not found');
  await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${initialRequest.groupId} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "withdrawal_requests" WHERE "id" = ${requestId} FOR UPDATE`;
  const request = await tx.withdrawalRequest.findUniqueOrThrow({
    where: { id: requestId },
  });
  if (request.status !== 'pending') return request.status;
  const wallet = await tx.groupWallet.findUnique({
    where: { id: request.groupId },
    select: { approvalsRequired: true },
  });
  if (!wallet) throw new NotFoundException('Group wallet not found');

  const activeMemberCount = await tx.groupMember.count({
    where: { groupId: request.groupId },
  });
  const effectiveRequired = effectiveApprovalsRequired(
    wallet.approvalsRequired,
    activeMemberCount,
  );
  const eligibleApprover = {
    approverId: { not: request.requestedBy },
    approver: { memberships: { some: { groupId: request.groupId } } },
  };
  const [approveCount, rejectCount] = await Promise.all([
    tx.withdrawalApproval.count({
      where: {
        requestId,
        decision: 'approved',
        ...eligibleApprover,
      },
    }),
    tx.withdrawalApproval.count({
      where: {
        requestId,
        decision: 'rejected',
        ...eligibleApprover,
      },
    }),
  ]);

  if (approveCount >= effectiveRequired) {
    await settleGroupWithdrawal(tx, request, actorId);
    return 'approved';
  }

  const maxEligibleApprovers = activeMemberCount - 1;
  if (rejectCount > maxEligibleApprovers - effectiveRequired) {
    await tx.withdrawalRequest.update({
      where: { id: request.id },
      data: { status: 'rejected' },
    });
    return 'rejected';
  }

  return 'pending';
}

async function settleGroupWithdrawal(
  tx: Prisma.TransactionClient,
  request: {
    id: number;
    groupId: number;
    requestedBy: number;
    amount: Prisma.Decimal;
  },
  actorId: number,
) {
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${request.requestedBy} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "user_id" = ${request.requestedBy} AND "status" = 'active' ORDER BY "id" ASC FOR UPDATE`;

  let personalAccount = await tx.account.findFirst({
    where: { userId: request.requestedBy, status: 'active' },
    orderBy: { id: 'asc' },
  });
  if (!personalAccount) {
    personalAccount = await tx.account.create({
      data: {
        userId: request.requestedBy,
        accountNumber: `NB-${randomUUID()}`,
        status: 'active',
      },
    });
  }

  const wallet = await tx.groupWallet.findUnique({
    where: { id: request.groupId },
  });
  if (!wallet || wallet.balance.lt(request.amount)) {
    throw new BadRequestException('Insufficient group wallet balance');
  }

  await tx.account.update({
    where: { id: personalAccount.id },
    data: { balance: { increment: request.amount } },
  });
  await tx.groupWallet.update({
    where: { id: request.groupId },
    data: { balance: { decrement: request.amount } },
  });
  const transaction = await tx.transaction.create({
    data: {
      type: 'group_withdrawal_credit',
      amount: request.amount,
      status: 'success',
      paymentStatus: PaymentStatus.COMPLETED,
      accountId: personalAccount.id,
      groupId: request.groupId,
      withdrawalRequestId: request.id,
      referenceNo: `GW-${randomUUID()}`,
      idempotencyKey: `group-withdrawal-${request.id}`,
    },
  });
  await tx.withdrawalRequest.update({
    where: { id: request.id },
    data: { status: 'approved' },
  });
  await appendAuditEntry(tx, {
    userId: actorId,
    action: 'APPROVE_AND_SETTLE_WITHDRAWAL',
    entityType: 'WithdrawalRequest',
    entityId: request.id,
    details: {
      transactionId: transaction.id,
      creditedToUserId: request.requestedBy,
      amount: transaction.amount.toFixed(2),
    },
  });
}
