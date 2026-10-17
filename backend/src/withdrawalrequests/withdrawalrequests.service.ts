import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWithdrawalrequestDto } from './dto/create-withdrawalrequest.dto';
import { UpdateWithdrawalrequestDto } from './dto/update-withdrawalrequest.dto';

@Injectable()
export class WithdrawalrequestsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateWithdrawalrequestDto) {
    return this.prisma.withdrawalRequest.create({
      data: { groupId: input.groupId, requestedBy: input.requestedBy, amount: input.amount, purpose: input.purpose.trim() },
      include: { approvals: true },
    });
  }

  findAll() {
    return this.prisma.withdrawalRequest.findMany({ include: { approvals: true }, orderBy: { createdAt: 'desc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.withdrawalRequest.findUnique({ where: { id }, include: { approvals: true } });
    if (!item) throw new NotFoundException('Withdrawal request not found');
    return item;
  }

  async update(id: number, input: UpdateWithdrawalrequestDto) {
    try {
      return await this.prisma.withdrawalRequest.update({
        where: { id },
        data: {
          ...(input.amount !== undefined && { amount: input.amount }),
          ...(input.purpose !== undefined && { purpose: input.purpose.trim() }),
          ...(input.status !== undefined && { status: input.status }),
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.withdrawalRequest.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Withdrawal request not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
