import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWithdrawalapprovalDto } from './dto/create-withdrawalapproval.dto';
import { UpdateWithdrawalapprovalDto } from './dto/update-withdrawalapproval.dto';
import { reconcileGroupWithdrawal } from '../withdrawalrequests/withdrawal-settlement';

@Injectable()
export class WithdrawalapprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    input: CreateWithdrawalapprovalDto,
    requester: AuthenticatedUser,
  ) {
    if (requester.role === 'admin') {
      throw new ForbiddenException(
        'Administrators cannot approve group withdrawals',
      );
    }
    if (input.approverId !== requester.id) {
      throw new ForbiddenException('You can only submit your own approval');
    }
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: input.requestId },
      include: { group: { include: { members: true } } },
    });
    if (!request) throw new NotFoundException('Withdrawal request not found');
    if (request.requestedBy === requester.id) {
      throw new ForbiddenException(
        'The requester cannot approve their own withdrawal',
      );
    }
    const membership = (request.group.members ?? []).find(
      (member) => member.userId === requester.id,
    );
    if (!membership) {
      throw new ForbiddenException(
        'Only group members can approve withdrawals',
      );
    }
    if (request.status === 'approved') {
      return this.prisma.transaction.findFirst({
        where: {
          withdrawalRequestId: request.id,
          type: 'group_withdrawal_credit',
        },
      });
    }
    if (request.status !== 'pending')
      throw new BadRequestException('Only pending withdrawals can be approved');
    try {
      const approval = await this.prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${request.groupId} FOR UPDATE`;
        await transaction.$queryRaw`SELECT "id" FROM "withdrawal_requests" WHERE "id" = ${input.requestId} FOR UPDATE`;
        const lockedRequest =
          await transaction.withdrawalRequest.findUniqueOrThrow({
            where: { id: input.requestId },
            include: { group: { include: { members: true } } },
          });
        if (lockedRequest.status !== 'pending') {
          throw new BadRequestException(
            'Only pending withdrawals can be approved',
          );
        }
        if (lockedRequest.requestedBy === requester.id) {
          throw new ForbiddenException(
            'The requester cannot approve their own withdrawal',
          );
        }
        if (
          !(lockedRequest.group.members ?? []).some(
            (member) => member.userId === requester.id,
          )
        ) {
          throw new ForbiddenException(
            'Only group members can approve withdrawals',
          );
        }
        const approval = await transaction.withdrawalApproval.create({
          data: {
            requestId: input.requestId,
            approverId: requester.id,
            decision: input.decision,
          },
        });
        await reconcileGroupWithdrawal(
          transaction,
          lockedRequest.id,
          requester.id,
        );
        return approval;
      });
      return approval;
    } catch (error) {
      if (this.isCode(error, 'P2002'))
        throw new ConflictException('This user already decided on the request');
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  findAll(requester: AuthenticatedUser) {
    return this.prisma.withdrawalApproval.findMany({
      where:
        requester.role === 'admin'
            ? undefined
            : {
              request: {
                group: {
                  members: { some: { userId: requester.id } },
                },
              },
            },
      orderBy: { decidedAt: 'desc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.withdrawalApproval.findUnique({
      where: { id },
      include: {
        request: {
          select: {
            group: { select: { members: { select: { userId: true } } } },
          },
        },
      },
    });
    if (!item) throw new NotFoundException('Withdrawal approval not found');
    if (
      requester.role === 'admin' ||
      !item.request.group.members.some(
        (member) => member.userId === requester.id,
      )
    ) {
      throw new ForbiddenException(
        'You must be a wallet member to view this approval',
      );
    }
    const { request: _request, ...approval } = item;
    return approval;
  }

  update(_id: number, _input: UpdateWithdrawalapprovalDto) {
    throw new ConflictException('Withdrawal approvals are immutable');
  }

  remove(_id: number) {
    throw new ConflictException('Withdrawal approvals are immutable');
  }

  private isCode(error: unknown, code: string) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === code
    );
  }
}
