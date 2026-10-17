import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateTransactionDto) {
    return this.prisma.transaction.create({
      data: {
        type: input.type,
        amount: input.amount,
        accountId: input.accountId,
        withdrawalRequestId: input.withdrawalRequestId,
        groupId: input.groupId,
        contributionId: input.contributionId,
        referenceNo: input.referenceNo,
      },
    });
  }

  findAll() {
    return this.prisma.transaction.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.transaction.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Transaction not found');
    return item;
  }

  async update(id: number, input: UpdateTransactionDto) {
    try {
      return await this.prisma.transaction.update({
        where: { id },
        data: {
          ...(input.type !== undefined && { type: input.type }),
          ...(input.amount !== undefined && { amount: input.amount }),
          ...(input.status !== undefined && { status: input.status }),
          ...(input.referenceNo !== undefined && { referenceNo: input.referenceNo }),
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Transaction not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.transaction.update({ where: { id }, data: { status: 'voided' } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Transaction not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
