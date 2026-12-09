import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateTransactionDto, requester: AuthenticatedUser) {
    if (
      input.type !== 'contribution' ||
      input.accountId === undefined ||
      input.groupId === undefined
    ) {
      if (requester.role !== 'admin') {
        throw new ForbiddenException(
          'Only members can record contributions; other ledger entries are system-managed',
        );
      }
      return this.prisma.transaction.create({ data: input });
    }

    const membership = await this.prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId: input.groupId, userId: requester.id },
      },
    });
    if (!membership)
      throw new ForbiddenException('You must be a wallet member to contribute');

    return this.prisma.$transaction(async (transaction) => {
      const account = await transaction.account.findUnique({
        where: { id: input.accountId },
      });
      if (!account || account.userId !== requester.id) {
        throw new ForbiddenException(
          'You can only contribute from your own account',
        );
      }
      if (account.status !== 'active' || account.balance.lt(input.amount)) {
        throw new BadRequestException('Insufficient account balance');
      }
      await transaction.account.update({
        where: { id: account.id },
        data: { balance: { decrement: input.amount } },
      });
      await transaction.groupWallet.update({
        where: { id: input.groupId },
        data: { balance: { increment: input.amount } },
      });
      return transaction.transaction.create({
        data: {
          type: 'contribution',
          amount: input.amount,
          status: 'success',
          accountId: input.accountId,
          groupId: input.groupId,
          contributionId: input.contributionId,
          referenceNo: input.referenceNo,
        },
      });
    });
  }

  findAll(requester: AuthenticatedUser) {
    return this.prisma.transaction.findMany({
      where:
        requester.role === 'admin'
          ? undefined
          : {
              OR: [
                { account: { userId: requester.id } },
                {
                  group: {
                    members: { some: { userId: requester.id } },
                  },
                },
              ],
            },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.transaction.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Transaction not found');
    if (requester.role !== 'admin') {
      const ownsAccount = item.accountId
        ? await this.prisma.account.findFirst({
            where: { id: item.accountId, userId: requester.id },
            select: { id: true },
          })
        : null;
      const isGroupMember = item.groupId
        ? await this.prisma.groupMember.findUnique({
            where: {
              groupId_userId: {
                groupId: item.groupId,
                userId: requester.id,
              },
            },
            select: { id: true },
          })
        : null;
      if (!ownsAccount && !isGroupMember) {
        throw new ForbiddenException('You can only view your own transactions');
      }
    }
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
          ...(input.referenceNo !== undefined && {
            referenceNo: input.referenceNo,
          }),
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Transaction not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.transaction.update({
        where: { id },
        data: { status: 'voided' },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Transaction not found');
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
