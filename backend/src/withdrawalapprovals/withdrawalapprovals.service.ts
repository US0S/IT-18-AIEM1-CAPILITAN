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
import { XenditService } from '../xendit/xendit.service';
import { PaymentStatus } from '../generated/prisma/client';
import { randomUUID } from 'node:crypto';

@Injectable()
export class WithdrawalapprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly xenditService: XenditService,
  ) {}

  async create(
    input: CreateWithdrawalapprovalDto,
    requester: AuthenticatedUser,
  ) {
    if (input.approverId !== requester.id) {
      throw new ForbiddenException('You can only submit your own approval');
    }
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: input.requestId },
      include: { group: { include: { members: true } }, approvals: true },
    });
    if (!request) throw new NotFoundException('Withdrawal request not found');
    const membership = request.group.members.find(
      (member) => member.userId === requester.id,
    );
    if (requester.role !== 'admin' && membership?.role !== 'owner') {
      throw new ForbiddenException(
        'Only the wallet owner or an administrator can approve withdrawals',
      );
    }
    if (request.status === 'approved') {
      return this.xenditService.submitApprovedGroupWithdrawal(request.id);
    }
    if (request.status !== 'pending')
      throw new BadRequestException('Only pending withdrawals can be approved');
    try {
      const approval = await this.prisma.$transaction(async (transaction) => {
        await transaction.$queryRaw`SELECT "id" FROM "withdrawal_requests" WHERE "id" = ${input.requestId} FOR UPDATE`;
        const lockedRequest =
          await transaction.withdrawalRequest.findUniqueOrThrow({
            where: { id: input.requestId },
            include: { group: true, approvals: true },
          });
        if (lockedRequest.status !== 'pending') {
          throw new BadRequestException(
            'Only pending withdrawals can be approved',
          );
        }
        const approval = await transaction.withdrawalApproval.create({
          data: {
            requestId: input.requestId,
            approverId: requester.id,
            decision: input.decision,
          },
        });
        const approvals = [...lockedRequest.approvals, approval];
        const rejected = approvals.some((item) => item.decision === 'rejected');
        const approvedCount = approvals.filter(
          (item) => item.decision === 'approved',
        ).length;
        if (rejected) {
          await transaction.withdrawalRequest.update({
            where: { id: lockedRequest.id },
            data: { status: 'rejected' },
          });
        } else if (approvedCount >= lockedRequest.group.approvalsRequired) {
          await transaction.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${lockedRequest.groupId} FOR UPDATE`;
          const wallet = await transaction.groupWallet.findUnique({
            where: { id: lockedRequest.groupId },
          });
          if (!wallet || wallet.balance.lt(lockedRequest.amount)) {
            throw new BadRequestException('Insufficient group wallet balance');
          }
          await transaction.groupWallet.update({
            where: { id: lockedRequest.groupId },
            data: { balance: { decrement: lockedRequest.amount } },
          });
          await transaction.withdrawalRequest.update({
            where: { id: lockedRequest.id },
            data: { status: 'approved' },
          });
          const ledger = await transaction.transaction.create({
            data: {
              type: 'group_cash_out',
              amount: lockedRequest.amount,
              status: 'pending',
              paymentStatus: PaymentStatus.PENDING,
              payoutChannel: lockedRequest.payoutChannel,
              groupId: lockedRequest.groupId,
              withdrawalRequestId: lockedRequest.id,
              referenceNo: `GCO-${randomUUID()}`,
              idempotencyKey: `group-withdrawal-${lockedRequest.id}`,
            },
          });
          await this.xenditService.recordPaymentAudit(
            transaction,
            requester.id,
            'group_cash_out.reserved',
            ledger.id,
            {
              referenceNo: ledger.referenceNo!,
              amount: ledger.amount.toFixed(2),
            },
          );
        }
        return approval;
      });
      if (input.decision === 'approved') {
        const latestRequest =
          await this.prisma.withdrawalRequest.findUniqueOrThrow({
            where: { id: request.id },
          });
        if (latestRequest.status === 'approved') {
          return {
            approval,
            payout: await this.xenditService.submitApprovedGroupWithdrawal(
              request.id,
            ),
          };
        }
      }
      return approval;
    } catch (error) {
      if (this.isCode(error, 'P2002'))
        throw new ConflictException('This user already decided on the request');
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  findAll() {
    return this.prisma.withdrawalApproval.findMany({
      orderBy: { decidedAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const item = await this.prisma.withdrawalApproval.findUnique({
      where: { id },
    });
    if (!item) throw new NotFoundException('Withdrawal approval not found');
    return item;
  }

  async update(id: number, input: UpdateWithdrawalapprovalDto) {
    try {
      return await this.prisma.withdrawalApproval.update({
        where: { id },
        data: input,
      });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Withdrawal approval not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.withdrawalApproval.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Withdrawal approval not found');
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
}
