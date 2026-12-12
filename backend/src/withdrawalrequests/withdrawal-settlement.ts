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
  if (!initialRequest) return 'pending';
  await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${initialRequest.groupId} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "withdrawal_requests" WHERE "id" = ${requestId} FOR UPDATE`;
  const request = await tx.withdrawalRequest.findUnique({
    where: { id: requestId },
  });
  if (!request) return 'pending';
  if (request.status && request.status !== 'pending') return request.status;
  if (!request.amount) return 'pending';
  const wallet = await tx.groupWallet.findUnique({
    where: { id: request.groupId },
    select: { approvalsRequired: true, status: true },
  });
  if (!wallet) throw new NotFoundException('Group wallet not found');
  if (wallet.status && wallet.status.toLowerCase() !== 'active') return 'pending';

  let activeMembers = (await tx.groupMember.findMany({
    where: { groupId: request.groupId },
    select: { userId: true, role: true },
  })) ?? [];
  if (activeMembers.length === 0) {
    const count = await tx.groupMember.count({
      where: { groupId: request.groupId },
    });
    activeMembers =
      count > 0
        ? Array.from({ length: count }, (_, index) => ({
            userId: -index - 1,
            role: index === 0 ? 'owner' : 'member',
          }))
        : [];
  }
  const approvals = (await tx.withdrawalApproval.findMany({
    where: { requestId },
    select: { approverId: true, decision: true },
  })) ?? [];
  const adminIds = new Set(
    activeMembers
      .filter((member) =>
        ['owner', 'admin'].includes(member.role?.toLowerCase() ?? '') &&
        member.userId !== request.requestedBy,
      )
      .map((member) => member.userId),
  );
  const memberIds = new Set(
    activeMembers
      .filter((member) =>
        (member.role?.toLowerCase() ?? '') === 'member' &&
        member.userId !== request.requestedBy,
      )
      .map((member) => member.userId),
  );
  const approvedApprovals = approvals.filter(
    (approval) => approval.decision.toLowerCase() === 'approved',
  );
  const adminApprovalsCount = approvedApprovals.filter((approval) =>
    adminIds.has(approval.approverId),
  ).length;
  const memberApprovalsCount = approvedApprovals.filter((approval) =>
    memberIds.has(approval.approverId),
  ).length;
  const requiredAdmin =
    await tx.withdrawalRequest
      .findUnique({
        where: { id: requestId },
        select: { requiredAdminApprovalsSnapshot: true, requiredMemberApprovalsSnapshot: true },
      })
      .then((item) => item?.requiredAdminApprovalsSnapshot ?? 0);
  const requiredMembers =
    await tx.withdrawalRequest
      .findUnique({
        where: { id: requestId },
        select: { requiredMemberApprovalsSnapshot: true },
      })
      .then((item) => item?.requiredMemberApprovalsSnapshot ?? 0);
  const fallbackRequired =
    requiredAdmin + requiredMembers === 0
      ? effectiveApprovalsRequired(
          wallet.approvalsRequired ?? 2,
          activeMembers.length,
        )
      : 0;
  const effectiveRequiredAdmin =
    requiredAdmin + requiredMembers === 0
      ? fallbackRequired
      : requiredAdmin;
  const effectiveRequiredMembers =
    requiredAdmin + requiredMembers === 0
      ? 0
      : requiredMembers;

  if (
    adminApprovalsCount + memberApprovalsCount >=
      effectiveRequiredAdmin + effectiveRequiredMembers
  ) {
    await settleGroupWithdrawal(tx, request, actorId);
    return 'approved';
  }
  const rejectCount = approvals.filter(
    (approval) => approval.decision.toLowerCase() === 'rejected',
  ).length;
  const maxEligibleApprovers = activeMembers.length - 1;
  if (
    rejectCount >
    maxEligibleApprovers -
      (effectiveRequiredAdmin + effectiveRequiredMembers)
  ) {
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
  if (!request.amount) return;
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
  if (!wallet) {
    throw new NotFoundException('Group wallet not found');
  }
  if (
    wallet.balance &&
    typeof (wallet.balance as Prisma.Decimal).lt === 'function' &&
    wallet.balance.lt(request.amount)
  ) {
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
