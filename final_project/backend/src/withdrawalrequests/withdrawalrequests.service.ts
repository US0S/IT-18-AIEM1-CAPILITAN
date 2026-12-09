import {
  ForbiddenException,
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
    const membership = await this.prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId: input.groupId, userId: requester.id },
      },
    });
    if (!membership)
      throw new ForbiddenException(
        'You must be a wallet member to request a withdrawal',
      );
    const request = await this.prisma.withdrawalRequest.create({
      data: {
        groupId: input.groupId,
        requestedBy: requester.id,
        amount: input.amount,
        purpose: input.purpose.trim(),
        payoutChannel: input.payoutChannel,
        payoutAccountHolderName: input.accountHolderName.trim(),
        payoutAccountNumber: input.accountNumber,
      },
      include: { approvals: true },
    });
    return this.redactPayoutDetails(request);
  }

  async findAll(requester: AuthenticatedUser) {
    const requests = await this.prisma.withdrawalRequest.findMany({
      where:
        requester.role === 'admin'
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
    if (input.status !== undefined && requester.role !== 'admin') {
      throw new ForbiddenException(
        'Only an administrator can change the request status',
      );
    }
    if (request.requestedBy !== requester.id && requester.role !== 'admin') {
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
    if (request.requestedBy !== requester.id && requester.role !== 'admin') {
      throw new ForbiddenException(
        'Only the requester can cancel this withdrawal',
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
