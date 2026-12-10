import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWithdrawalrequestDto } from './dto/create-withdrawalrequest.dto';
import { UpdateWithdrawalrequestDto } from './dto/update-withdrawalrequest.dto';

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

      return tx.withdrawalRequest.create({
        data: {
          groupId: input.groupId,
          requestedBy: requester.id,
          amount: input.amount,
          purpose: input.purpose.trim(),
          approvalsRequiredSnapshot: wallet.approvalsRequired,
        },
        include: { approvals: true },
      });
    });
    return this.redactPayoutDetails(request);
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
    const requests = await this.prisma.withdrawalRequest.findMany({
      where:
        groupId !== undefined
          ? { groupId }
          : requester.role === 'admin'
            ? undefined
            : { group: { members: { some: { userId: requester.id } } } },
      include: { approvals: true },
      orderBy: { createdAt: 'desc' },
    });
    return requests.map((request) => this.redactPayoutDetails(request));
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.withdrawalRequest.findUnique({
      where: { id },
      include: { approvals: true },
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
    return this.redactPayoutDetails(item);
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
      return this.redactPayoutDetails(updated);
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
      return this.redactPayoutDetails(deleted);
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
