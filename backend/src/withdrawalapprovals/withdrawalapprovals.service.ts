import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWithdrawalapprovalDto } from './dto/create-withdrawalapproval.dto';
import { UpdateWithdrawalapprovalDto } from './dto/update-withdrawalapproval.dto';

@Injectable()
export class WithdrawalapprovalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateWithdrawalapprovalDto) {
    try {
      const approval = await this.prisma.withdrawalApproval.create({ data: input });
      const request = await this.prisma.withdrawalRequest.findUniqueOrThrow({
        where: { id: input.requestId },
        include: { group: true, approvals: true },
      });
      const rejected = request.approvals.some((item) => item.decision === 'rejected');
      const approvedCount = request.approvals.filter((item) => item.decision === 'approved').length;
      if (rejected || approvedCount >= request.group.approvalsRequired) {
        await this.prisma.withdrawalRequest.update({
          where: { id: request.id },
          data: { status: rejected ? 'rejected' : 'approved' },
        });
      }
      return approval;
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
