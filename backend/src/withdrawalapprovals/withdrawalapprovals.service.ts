import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWithdrawalapprovalDto } from './dto/create-withdrawalapproval.dto';
import { UpdateWithdrawalapprovalDto } from './dto/update-withdrawalapproval.dto';

@Injectable()
export class WithdrawalapprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateWithdrawalapprovalDto, requester: AuthenticatedUser) {
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: input.requestId },
      include: { group: { include: { members: true } }, approvals: true },
    });
    if (!request) throw new NotFoundException('Withdrawal request not found');
    const membership = request.group.members.find((member) => member.userId === requester.id);
    if (requester.role !== 'admin' && membership?.role !== 'owner') {
      throw new ForbiddenException('Only the wallet owner or an administrator can approve withdrawals');
    }
    if (request.status !== 'pending') throw new BadRequestException('Only pending withdrawals can be approved');
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const approval = await transaction.withdrawalApproval.create({
          data: { requestId: input.requestId, approverId: requester.id, decision: input.decision },
        });
        const approvals = [...request.approvals, approval];
        const rejected = approvals.some((item) => item.decision === 'rejected');
        const approvedCount = approvals.filter((item) => item.decision === 'approved').length;
        if (rejected) {
          await transaction.withdrawalRequest.update({ where: { id: request.id }, data: { status: 'rejected' } });
        } else if (approvedCount >= request.group.approvalsRequired) {
          const wallet = await transaction.groupWallet.findUnique({ where: { id: request.groupId } });
          if (!wallet || wallet.balance.lt(request.amount)) {
            throw new BadRequestException('Insufficient group wallet balance');
          }
          await transaction.groupWallet.update({
            where: { id: request.groupId },
            data: { balance: { decrement: request.amount } },
          });
          await transaction.withdrawalRequest.update({ where: { id: request.id }, data: { status: 'approved' } });
          await transaction.transaction.create({
            data: {
              type: 'withdrawal',
              amount: request.amount,
              status: 'success',
              groupId: request.groupId,
              withdrawalRequestId: request.id,
            },
          });
        }
        return approval;
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) throw new ConflictException('This user already decided on the request');
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  findAll() {
    return this.prisma.withdrawalApproval.findMany({ orderBy: { decidedAt: 'desc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.withdrawalApproval.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Withdrawal approval not found');
    return item;
  }

  async update(id: number, input: UpdateWithdrawalapprovalDto) {
    try {
      return await this.prisma.withdrawalApproval.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Withdrawal approval not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.withdrawalApproval.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Withdrawal approval not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
