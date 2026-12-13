import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import {
  hasListQuery,
  listPage,
  normalizeListQuery,
  type ListQuery,
} from '../common/list-query';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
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

    const groupWallet = await this.prisma.groupWallet.findUnique({
      where: { id: input.groupId },
      select: { id: true, status: true },
    });
    if (!groupWallet) throw new NotFoundException('Group wallet not found');
    if (groupWallet.status.toLowerCase() !== 'active') {
      throw new ConflictException(
        'Archived group wallets cannot accept contributions',
      );
    }

    return this.prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${input.groupId} FOR UPDATE`;
      const lockedWallet = await transaction.groupWallet.findUnique({
        where: { id: input.groupId },
        select: { status: true },
      });
      if (!lockedWallet) throw new NotFoundException('Group wallet not found');
      if (lockedWallet.status.toLowerCase() !== 'active') {
        throw new ConflictException(
          'Archived group wallets cannot accept contributions',
        );
      }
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

  async findAll(requester: AuthenticatedUser, query: ListQuery = {}) {
    const isAdmin = requester.role.toLowerCase() === 'admin';
    const accessFilter: Prisma.TransactionWhereInput | undefined = isAdmin
      ? undefined
      : {
          OR: [
            { group: { members: { some: { userId: requester.id } } } },
            { account: { userId: requester.id } },
            { groupId: null, vault: { userId: requester.id } },
          ],
        };
    const include = {
      withdrawalRequest: { select: { purpose: true } },
      contribution: { select: { title: true } },
      ...(isAdmin
        ? {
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
          group: { select: { id: true, name: true } },
        }
        : {}),
    };

    if (!hasListQuery(query)) {
      return this.prisma.transaction.findMany({
        where: accessFilter,
        include,
        orderBy: { createdAt: 'desc' },
      });
    }

    const { page, limit, skip, search } = normalizeListQuery(query);
    const clauses: Prisma.TransactionWhereInput[] = [];
    if (accessFilter) clauses.push(accessFilter);
    if (query.type?.trim()) {
      const selectedType = query.type.trim().toLowerCase();
      const typeAliases: Record<string, string[]> = {
        deposit: ['cash_in', 'CASH_IN', 'deposit', 'DEPOSIT'],
        withdrawal: ['cash_out', 'CASH_OUT', 'account_withdrawal', 'ACCOUNT_WITHDRAWAL'],
      };
      const aliases = typeAliases[selectedType];
      if (aliases) {
        clauses.push({
          OR: aliases.map((type) => ({
            type: { equals: type },
          })),
        });
      } else {
      clauses.push({
        type: { contains: query.type.trim(), mode: 'insensitive' },
      });
      }
    }
    if (query.status?.trim()) {
      const status = query.status.trim().toUpperCase();
      const statusFilters: Record<string, Prisma.TransactionWhereInput[]> = {
        COMPLETED: [
          { paymentStatus: 'COMPLETED' },
          { paymentStatus: null, status: 'success' },
        ],
        PENDING: [
          { paymentStatus: 'PENDING' },
          { paymentStatus: null, status: 'pending' },
        ],
        FAILED: [
          { paymentStatus: 'FAILED' },
          { paymentStatus: 'REVERSED' },
          { paymentStatus: null, status: 'failed' },
        ],
      };
      const statusClause = statusFilters[status] ?? [];
      if (statusClause.length === 0) {
        throw new BadRequestException('status must be COMPLETED, PENDING, or FAILED');
      }
      clauses.push({ OR: statusClause });
    }
    if (query.scope?.trim()) {
      const scope = query.scope.trim().toUpperCase();
      if (scope === 'PERSONAL') clauses.push({ groupId: null });
      else if (scope === 'GROUP') clauses.push({ groupId: { not: null } });
      else throw new BadRequestException('scope must be PERSONAL or GROUP');
    }
    if (search) {
      const searchConditions: Prisma.TransactionWhereInput[] = [
        { type: { contains: search, mode: 'insensitive' } },
        { referenceNo: { contains: search, mode: 'insensitive' } },
        { withdrawalRequest: { purpose: { contains: search, mode: 'insensitive' } } },
        { contribution: { title: { contains: search, mode: 'insensitive' } } },
        { group: { name: { contains: search, mode: 'insensitive' } } },
        { account: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
        { account: { user: { nickname: { contains: search, mode: 'insensitive' } } } },
      ];
      const amount = Number(search);
      if (Number.isFinite(amount)) searchConditions.push({ amount });
      clauses.push({ OR: searchConditions });
    }
    const where: Prisma.TransactionWhereInput = clauses.length
      ? { AND: clauses }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.transaction.count({ where }),
    ]);
    return listPage(items, total, page, limit);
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
      cash_in: 'DEPOSIT',
      CASH_IN: 'DEPOSIT',
      deposit: 'DEPOSIT',
      DEPOSIT: 'DEPOSIT',
      cash_out: 'ACCOUNT_WITHDRAWAL',
      CASH_OUT: 'ACCOUNT_WITHDRAWAL',
      account_withdrawal: 'ACCOUNT_WITHDRAWAL',
      ACCOUNT_WITHDRAWAL: 'ACCOUNT_WITHDRAWAL',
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
