import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import type {
  TransactionDetailDto,
  TransactionDetailStatus,
} from './dto/transaction-detail.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateTransactionDto, requester: AuthenticatedUser) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot create ledger entries');
    }
    if (
      input.type !== 'contribution' ||
      input.accountId === undefined ||
      input.groupId === undefined
    ) {
      throw new ForbiddenException(
        'Only members can record contributions; other ledger entries are system-managed',
      );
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
    const isAdmin = requester.role.toLowerCase() === 'admin';
    return this.prisma.transaction.findMany({
      where:
        isAdmin
          ? undefined
          : {
              OR: [
                {
                  group: {
                    members: { some: { userId: requester.id } },
                  },
                },
                { account: { userId: requester.id } },
                {
                  groupId: null,
                  vault: { userId: requester.id },
                },
              ],
            },
      ...(isAdmin && {
        include: {
          account: {
            select: {
              user: {
                select: {
                  fullName: true,
                  firstName: true,
                  lastName: true,
                  nickname: true,
                  email: true,
                },
              },
            },
          },
          group: {
            select: { id: true, name: true },
          },
        },
      }),
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    return this.findOneDetail(id, requester);
  }

  async findOneDetail(
    id: number,
    requester: AuthenticatedUser,
  ): Promise<TransactionDetailDto> {
    const item = await this.prisma.transaction.findUnique({
      where: { id },
      include: {
        account: {
          select: {
            userId: true,
            accountNumber: true,
            user: {
              select: {
                fullName: true,
                firstName: true,
                lastName: true,
                nickname: true,
                email: true,
              },
            },
          },
        },
        group: {
          select: {
            id: true,
            name: true,
            members: {
              where: { userId: requester.id },
              select: { userId: true },
            },
          },
        },
        vault: { select: { userId: true, name: true } },
        withdrawalRequest: { select: { purpose: true } },
        contribution: { select: { title: true } },
      },
    });
    if (!item) throw new NotFoundException('Transaction not found');
    let accountOwner = false;
    let groupMember = false;
    let vaultOwner = false;
    const isAdmin = requester.role.toLowerCase() === 'admin';
    if (!isAdmin) {
      accountOwner = item.account?.userId === requester.id;
      groupMember =
        item.group?.members.some((member) => member.userId === requester.id) ??
        false;
      vaultOwner = item.vault?.userId === requester.id;
      const hasPersonalContext =
        item.accountId !== null || item.vaultId !== null;
      const isAuthorized =
        item.groupId !== null
          ? groupMember || accountOwner
          : hasPersonalContext && (accountOwner || vaultOwner);
      if (!isAuthorized) {
        throw new ForbiddenException('You can only view your own transactions');
      }
    }

    return {
      id: item.id,
      scope: item.groupId !== null ? 'GROUP' : 'PERSONAL',
      type: this.normalizeType(item.type),
      amount: item.amount.toFixed(2),
      status: this.normalizeStatus(item.status, item.paymentStatus),
      referenceNo: item.referenceNo,
      idempotencyKey: item.idempotencyKey,
      createdAt: item.createdAt,
      accountOrWalletName:
        item.group?.name ??
        (item.account
          ? isAdmin && item.account.user
            ? `Personal Account · ${this.userName(item.account.user)}`
            : 'Personal Account'
          : null),
      userName: item.account?.user && (isAdmin || accountOwner)
        ? this.userName(item.account.user)
        : null,
      groupName: item.group?.name ?? null,
      accountNumber:
        isAdmin || accountOwner
          ? (item.account?.accountNumber ?? null)
          : null,
      vaultName:
        isAdmin || vaultOwner
          ? (item.vault?.name ?? null)
          : null,
      purposeOrDescription:
        item.withdrawalRequest?.purpose ?? item.contribution?.title ?? null,
      paymentChannel: item.paymentChannel ?? item.payoutChannel,
      externalReference: item.providerId,
      statusNote:
        item.statusNote ??
        (this.normalizeStatus(item.status, item.paymentStatus) === 'FAILED'
          ? 'Transaction marked failed.'
          : null),
    };
  }

  update(_id: number, _input: UpdateTransactionDto) {
    throw new ConflictException(
      'Ledger transactions are immutable; use a reversal workflow',
    );
  }

  remove(_id: number) {
    throw new ConflictException(
      'Ledger transactions are immutable; use a reversal workflow',
    );
  }

  private normalizeType(type: string) {
    const types: Record<string, string> = {
      cash_in: 'CASH_IN',
      cash_out: 'CASH_OUT',
      vault_deposit: 'VAULT_DEPOSIT',
      vault_withdrawal: 'VAULT_WITHDRAWAL',
      vault_interest: 'VAULT_INTEREST',
      contribution: 'CONTRIBUTION',
      contribution_payment: 'CONTRIBUTION',
      group_cash_out: 'GROUP_WITHDRAWAL',
      group_withdrawal_credit: 'GROUP_WITHDRAWAL',
      group_withdrawal: 'GROUP_WITHDRAWAL',
      withdrawal: 'GROUP_WITHDRAWAL',
    };
    return types[type] ?? type.toUpperCase();
  }

  private userName(user: {
    fullName: string;
    firstName: string | null;
    lastName: string | null;
    nickname: string | null;
  }) {
    return (
      user.nickname ||
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.fullName
    );
  }

  private normalizeStatus(
    status: string,
    paymentStatus: string | null,
  ): TransactionDetailStatus {
    const normalized = paymentStatus?.toUpperCase() ?? status.toUpperCase();
    if (normalized === 'COMPLETED' || normalized === 'SUCCESS') {
      return 'COMPLETED';
    }
    if (normalized === 'PENDING') return 'PENDING';
    return 'FAILED';
  }
}
