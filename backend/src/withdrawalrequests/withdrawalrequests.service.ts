import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { effectiveApprovalsRequired } from '../groupwallets/group-approvals';
import { CreateWithdrawalrequestDto } from './dto/create-withdrawalrequest.dto';
import { UpdateWithdrawalrequestDto } from './dto/update-withdrawalrequest.dto';
import { reconcileGroupWithdrawal } from './withdrawal-settlement';
import { calculateWithdrawalGovernance } from './withdrawal-governance';
import { effectiveApprovalsRequired } from '../groupwallets/group-approvals';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class WithdrawalrequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: CreateWithdrawalrequestDto,
    requester: AuthenticatedUser,
  ) {
    if (requester.role === 'admin') {
      throw new ForbiddenException(
        'Administrators cannot create group withdrawal requests',
      );
    }
    const request = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${input.groupId} FOR UPDATE`;
      const wallet = await tx.groupWallet.findUnique({
        where: { id: input.groupId },
      });
      if (!wallet) throw new NotFoundException('Group wallet not found');
      if (wallet.status && wallet.status.toLowerCase() !== 'active') {
        throw new ConflictException('This group wallet is closed');
      }
      if (
        wallet.balance &&
        new Prisma.Decimal(wallet.balance).lt(input.amount)
      ) {
        throw new BadRequestException('Insufficient group wallet balance');
      }
      const membership = await tx.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: input.groupId, userId: requester.id },
        },
      });
      if (!membership) {
        throw new ForbiddenException(
          'You must be a wallet member to request a withdrawal',
        );
      }

      const overdue = await tx.contributionDue.findFirst({
        where: {
          groupId: input.groupId,
          dueDate: { lt: this.startOfToday() },
          payments: { none: { userId: requester.id } },
        },
        select: { id: true },
      });
      if (overdue) {
        throw new ForbiddenException(
          'Overdue contribution dues must be paid before requesting a withdrawal',
        );
      }

      const cooldownStart = new Date(Date.now() - 6 * 60 * 60 * 1000);
      const recentRequest = await tx.withdrawalRequest.findFirst({
        where: {
          groupId: input.groupId,
          createdAt: { gte: cooldownStart },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (recentRequest) {
        throw new HttpException(
          'A withdrawal request was created within the last 6 hours',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      let activeMembers = (await tx.groupMember.findMany({
        where: { groupId: input.groupId },
        select: { userId: true, role: true },
      })) ?? [];
      if (activeMembers.length === 0) {
        const activeMemberCount = await tx.groupMember.count({
          where: { groupId: input.groupId },
        });
        activeMembers =
          activeMemberCount > 0
            ? [
                { userId: wallet.ownerId, role: 'owner' },
                ...Array.from({ length: Math.max(0, activeMemberCount - 1) }, (_, index) => ({
                  userId: -index - 1,
                  role: 'member',
                })),
              ]
            : [];
      }
      const authorityCount = activeMembers.filter((member) =>
        ['owner', 'admin'].includes(member.role?.toLowerCase() ?? ''),
      ).length;
      const regularMemberCount = activeMembers.filter((member) =>
        (member.role?.toLowerCase() ?? '') === 'member',
      ).length;
      const governance = calculateWithdrawalGovernance(
        authorityCount,
        regularMemberCount,
        membership.role,
        activeMembers.filter((member) =>
          ['owner', 'admin'].includes(member.role?.toLowerCase() ?? '') &&
          member.userId !== requester.id,
        ).length,
        activeMembers.filter((member) =>
          (member.role?.toLowerCase() ?? '') === 'member' &&
          member.userId !== requester.id,
        ).length,
      );
      const requiredApprovals =
        governance.requiredAdminApprovals +
        governance.requiredMemberApprovals;
      const withdrawalRequest = await tx.withdrawalRequest.create({
        data: {
          groupId: input.groupId,
          requestedBy: requester.id,
          amount: input.amount,
          purpose: input.purpose.trim(),
          approvalsRequiredSnapshot: Math.max(1, requiredApprovals),
          requiredAdminApprovalsSnapshot:
            governance.requiredAdminApprovals,
          requiredMemberApprovalsSnapshot:
            governance.requiredMemberApprovals,
          status: 'pending',
        },
        include: { approvals: true },
      });
      let status = withdrawalRequest.status;
      if (requiredApprovals === 0) {
        status = await reconcileGroupWithdrawal(
          tx,
          withdrawalRequest.id,
          requester.id,
        );
      }
      return { ...withdrawalRequest, status };
    });
    return this.redactPayoutDetails({
      ...request,
      effectiveApprovalCount: 0,
    });
  }

  async findAll(requester: AuthenticatedUser, groupId?: number) {
    if (
      groupId !== undefined &&
      requester.role !== 'admin' &&
      !(await this.prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId, userId: requester.id } },
        select: { id: true },
      }))
    ) {
      throw new ForbiddenException('You must be a wallet member to view requests');
    }
    const query = {
      where:
        groupId !== undefined
          ? { groupId }
          : requester.role === 'admin'
            ? undefined
            : { group: { members: { some: { userId: requester.id } } } },
      include: {
        approvals: true,
        group: {
          select: {
            approvalsRequired: true,
            members: { select: { userId: true, role: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    } as const;
    const requests = await this.prisma.withdrawalRequest.findMany(query);
    let reconciled = false;
    for (const request of requests) {
      if (request.status !== 'pending') continue;
      const status = await this.prisma.$transaction((tx) =>
        reconcileGroupWithdrawal(tx, request.id, requester.id),
      );
      reconciled ||= status !== 'pending';
    }
    const currentRequests = reconciled
      ? await this.prisma.withdrawalRequest.findMany(query)
      : requests;
    return currentRequests.map((request) =>
      this.redactPayoutDetails(this.withEffectiveApprovals(request)),
    );
  }

  async reconcile(id: number, requester: AuthenticatedUser) {
    await this.findOne(id, requester);
    await this.prisma.$transaction((tx) =>
      reconcileGroupWithdrawal(tx, id, requester.id),
    );
    return this.findOne(id, requester);
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.withdrawalRequest.findUnique({
      where: { id },
      include: {
        approvals: true,
        group: {
          select: {
            approvalsRequired: true,
            members: { select: { userId: true, role: true } },
          },
        },
      },
    });
    if (!item) throw new NotFoundException('Withdrawal request not found');
    if (requester.role !== 'admin') {
      const membership = await this.prisma.groupMember.findUnique({
        where: {
          groupId_userId: { groupId: item.groupId, userId: requester.id },
        },
      });
      if (!membership)
        throw new ForbiddenException(
          'You must be a wallet member to view this request',
        );
    }
    return this.redactPayoutDetails(this.withEffectiveApprovals(item));
  }

  async update(
    id: number,
    input: UpdateWithdrawalrequestDto,
    requester: AuthenticatedUser,
  ) {
    const request = await this.findOne(id, requester);
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot modify withdrawals');
    }
    if (request.status !== 'pending') {
      throw new ConflictException('Only pending withdrawals can be edited');
    }
    if (input.status === 'approved') {
      throw new ConflictException(
        'Withdrawals can only be approved by meeting the required quorum',
      );
    }
    if (request.requestedBy !== requester.id) {
      throw new ForbiddenException(
        'Only the requester can update this withdrawal',
      );
    }
    try {
      const updated = await this.prisma.withdrawalRequest.update({
        where: { id },
        data: {
          ...(input.amount !== undefined && { amount: input.amount }),
          ...(input.purpose !== undefined && { purpose: input.purpose.trim() }),
          ...(input.status !== undefined && { status: input.status }),
        },
      });
      return this.redactPayoutDetails({
        ...updated,
        approvalsRequiredSnapshot: request.approvalsRequiredSnapshot,
        effectiveApprovalCount: request.effectiveApprovalCount,
      });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  async remove(id: number, requester: AuthenticatedUser) {
    const request = await this.findOne(id, requester);
    if (request.requestedBy !== requester.id) {
      throw new ForbiddenException(
        'Only the requester can cancel this withdrawal',
      );
    }
    if (request.status !== 'pending' || request.approvals.length > 0) {
      throw new ConflictException(
        'Only pending withdrawals without approvals can be cancelled',
      );
    }
    try {
      const deleted = await this.prisma.withdrawalRequest.delete({
        where: { id },
      });
      return this.redactPayoutDetails({
        ...deleted,
        approvalsRequiredSnapshot: request.approvalsRequiredSnapshot,
        effectiveApprovalCount: request.effectiveApprovalCount,
      });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === code
    );
  }

  private startOfToday() {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return today;
  }

  private withEffectiveApprovals<
    T extends {
      approvalsRequiredSnapshot: number;
      requiredAdminApprovalsSnapshot: number;
      requiredMemberApprovalsSnapshot: number;
      requestedBy: number;
      approvals: Array<{ approverId: number; decision: string }>;
      group: {
        approvalsRequired?: number;
        members: Array<{ userId: number; role?: string }>;
      };
    },
  >(request: T) {
    const { group, ...safeRequest } = request;
    const activeMemberIds = new Set(group.members.map((member) => member.userId));
    const adminIds = new Set(
      group.members
        .filter((member) =>
          ['owner', 'admin'].includes(member.role?.toLowerCase() ?? '') &&
          member.userId !== request.requestedBy,
        )
        .map((member) => member.userId),
    );
    const memberIds = new Set(
      group.members
        .filter((member) =>
          (member.role?.toLowerCase() ?? '') === 'member' &&
          member.userId !== request.requestedBy,
        )
        .map((member) => member.userId),
    );
    const approved = request.approvals.filter(
      (approval) =>
        approval.decision === 'approved' &&
        approval.approverId !== request.requestedBy &&
        activeMemberIds.has(approval.approverId),
    );
    const snapshotAdmin = request.requiredAdminApprovalsSnapshot ?? 0;
    const snapshotMember = request.requiredMemberApprovalsSnapshot ?? 0;
    const snapshotTotal =
      snapshotAdmin + snapshotMember > 0
        ? snapshotAdmin + snapshotMember
        : effectiveApprovalsRequired(
            request.group.approvalsRequired ?? request.approvalsRequiredSnapshot,
            group.members.length,
          );
    return {
      ...safeRequest,
      approvalsRequiredSnapshot: snapshotTotal,
      effectiveApprovalCount:
        approved.length,
      requiredAdminApprovals:
        snapshotAdmin || snapshotTotal,
      requiredMemberApprovals:
        snapshotMember,
      adminApprovalsCount: approved.filter((approval) =>
        adminIds.has(approval.approverId),
      ).length,
      memberApprovalsCount: approved.filter((approval) =>
        memberIds.has(approval.approverId),
      ).length,
    };
  }

  private redactPayoutDetails<
    T extends {
      payoutAccountHolderName: string | null;
      payoutAccountNumber: string | null;
    },
  >(request: T) {
    const {
      payoutAccountHolderName: _holderName,
      payoutAccountNumber,
      ...safeRequest
    } = request;
    return {
      ...safeRequest,
      payoutAccountNumber: payoutAccountNumber
        ? payoutAccountNumber.length > 4
          ? `***${payoutAccountNumber.slice(-4)}`
          : '****'
        : null,
    };
  }
}
