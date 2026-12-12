import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { AuthenticatedUser } from '../auth/auth.types';
import {
  hasListQuery,
  listPage,
  normalizeListQuery,
  type ListQuery,
} from '../common/list-query';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { effectiveApprovalsRequired } from './group-approvals';
import { CreateGroupwalletDto } from './dto/create-groupwallet.dto';
import { UpdateGroupwalletDto } from './dto/update-groupwallet.dto';

@Injectable()
export class GroupwalletsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateGroupwalletDto, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot create group wallets');
    }
    const ownerId = requester.id;
    try {
      const wallet = await this.prisma.groupWallet.create({
        data: {
          name: input.name.trim(),
          ownerId,
          inviteCode: input.inviteCode.trim(),
          approvalsRequired: input.approvalsRequired ?? 2,
          members: { create: { userId: ownerId, role: 'owner' } },
        },
        include: { members: true },
      });
      return this.withEffectiveApprovals(wallet);
    } catch (error) {
      if (this.isCode(error, 'P2002')) throw new ConflictException('Invite code is already in use');
      throw error;
    }
  }

  async findAll(requester: AuthenticatedUser, query: ListQuery = {}) {
    const isAdmin = requester.role.toLowerCase() === 'admin';
    const adminInclude = {
      owner: {
        select: {
          fullName: true,
          firstName: true,
          lastName: true,
          nickname: true,
        },
      },
      members: {
        include: {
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
      _count: { select: { members: true } },
    } as const;
    const memberInclude = { members: true } as const;

    if (!hasListQuery(query)) {
      if (isAdmin) {
        const wallets = await this.prisma.groupWallet.findMany({
          include: adminInclude,
          orderBy: { id: 'asc' },
        });
        return wallets
          .filter((wallet) => (wallet.status ?? 'active').toLowerCase() !== 'deleted')
          .map((wallet) => ({
          ...this.withEffectiveApprovals(wallet),
          ownerName: this.userName(wallet.owner),
          totalMembers: wallet._count.members,
        }));
      }

      const wallets = await this.prisma.groupWallet.findMany({
        where: { members: { some: { userId: requester.id } } },
        include: memberInclude,
        orderBy: { id: 'asc' },
      });
      return wallets
        .filter((wallet) => (wallet.status ?? 'active').toLowerCase() !== 'deleted')
        .map((wallet) => this.withEffectiveApprovals(wallet));
    }

    const { page, limit, skip, search } = normalizeListQuery(query);
    const clauses: Prisma.GroupWalletWhereInput[] = [];
    clauses.push({ status: { not: 'deleted', mode: 'insensitive' } });
    if (!isAdmin) {
      clauses.push({ members: { some: { userId: requester.id } } });
    }
    if (query.status?.trim()) {
      const status = query.status.trim();
      if (!['active', 'archived'].includes(status.toLowerCase())) {
        throw new BadRequestException('status must be ACTIVE or ARCHIVED');
      }
      clauses.push({ status: { equals: status, mode: 'insensitive' } });
    }
    if (search) {
      const searchConditions: Prisma.GroupWalletWhereInput[] = [
        { name: { contains: search, mode: 'insensitive' } },
        { inviteCode: { contains: search, mode: 'insensitive' } },
      ];
      if (isAdmin) {
        searchConditions.push(
          { owner: { fullName: { contains: search, mode: 'insensitive' } } },
          { owner: { nickname: { contains: search, mode: 'insensitive' } } },
          { owner: { firstName: { contains: search, mode: 'insensitive' } } },
          { owner: { lastName: { contains: search, mode: 'insensitive' } } },
        );
      }
      clauses.push({
        OR: searchConditions,
      });
    }
    const where: Prisma.GroupWalletWhereInput = clauses.length ? { AND: clauses } : {};
    if (isAdmin) {
      const [wallets, total] = await Promise.all([
        this.prisma.groupWallet.findMany({
          where,
          include: adminInclude,
          orderBy: { id: 'asc' },
          skip,
          take: limit,
        }),
        this.prisma.groupWallet.count({ where }),
      ]);
      const items = wallets.map((wallet) => ({
        ...this.withEffectiveApprovals(wallet),
        ownerName: this.userName(wallet.owner),
        totalMembers: wallet._count.members,
      }));
      return listPage(items, total, page, limit);
    }

    const [wallets, total] = await Promise.all([
      this.prisma.groupWallet.findMany({
        where,
        include: memberInclude,
        orderBy: { id: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.groupWallet.count({ where }),
    ]);
    return listPage(
      wallets.map((wallet) => this.withEffectiveApprovals(wallet)),
      total,
      page,
      limit,
    );
  }

  async adminOverview(id: number, requester: AuthenticatedUser) {
    if (requester.role.toLowerCase() !== 'admin') {
      throw new ForbiddenException('Only administrators can inspect group wallets');
    }
    const wallet = await this.prisma.groupWallet.findUnique({
      where: { id },
      include: {
        owner: {
          select: {
            fullName: true,
            firstName: true,
            lastName: true,
            nickname: true,
          },
        },
        members: {
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                firstName: true,
                lastName: true,
                nickname: true,
                email: true,
                role: true,
                isActive: true,
              },
            },
          },
        },
        _count: { select: { members: true } },
        transactions: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: {
            account: {
              select: {
                user: {
                  select: {
                    fullName: true,
                    firstName: true,
                    lastName: true,
                    nickname: true,
                  },
                },
              },
            },
            contribution: { select: { title: true } },
            withdrawalRequest: { select: { purpose: true } },
          },
        },
      },
    });
    if (!wallet) throw new NotFoundException('Group wallet not found');

    const [contributions, withdrawals] = await Promise.all([
      this.prisma.transaction.aggregate({
        where: { groupId: id, type: 'contribution', status: 'success' },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: {
          groupId: id,
          type: {
            in: [
              'group_cash_out',
              'group_withdrawal_credit',
              'group_withdrawal',
              'withdrawal',
            ],
          },
          status: 'success',
        },
        _sum: { amount: true },
      }),
    ]);

    return {
      ...this.withEffectiveApprovals(wallet),
      ownerName: this.userName(wallet.owner),
      totalMembers: wallet._count.members,
      totalContributions: contributions._sum.amount?.toFixed(2) ?? '0.00',
      totalWithdrawals: withdrawals._sum.amount?.toFixed(2) ?? '0.00',
      groupTransactions: wallet.transactions.map((transaction) => ({
        id: transaction.id,
        type: transaction.type,
        amount: transaction.amount.toFixed(2),
        status: transaction.paymentStatus ?? transaction.status,
        referenceNo: transaction.referenceNo,
        createdAt: transaction.createdAt,
        userName: transaction.account
          ? this.userName(transaction.account.user)
          : null,
        purposeOrDescription:
          transaction.withdrawalRequest?.purpose ??
          transaction.contribution?.title ??
          null,
      })),
    };
  }

  async leave(id: number, requester: AuthenticatedUser) {
    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${id} FOR UPDATE`;
      const wallet = await tx.groupWallet.findUnique({
        where: { id },
        include: { members: true },
      });
      if (!wallet) throw new NotFoundException('Group wallet not found');
      if (wallet.ownerId === requester.id) {
        throw new BadRequestException(
          'Group owners cannot quit their own wallet. Empty the balance and terminate the wallet instead.',
        );
      }
      const membership = wallet.members.find(
        (member) => member.userId === requester.id,
      );
      if (!membership) {
        throw new ForbiddenException('You are not a member of this group wallet');
      }
      await tx.groupMember.delete({
        where: { groupId_userId: { groupId: id, userId: requester.id } },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: 'QUIT_GROUP_WALLET',
        entityType: 'GroupWallet',
        entityId: id,
        details: { role: membership.role },
      });
      return { left: true };
    });
  }

  async terminate(id: number, requester: AuthenticatedUser) {
    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${id} FOR UPDATE`;
      const wallet = await tx.groupWallet.findUnique({
        where: { id },
        select: { id: true, ownerId: true, balance: true, status: true },
      });
      if (!wallet) throw new NotFoundException('Group wallet not found');
      if (wallet.ownerId !== requester.id) {
        throw new ForbiddenException(
          'Only the group wallet owner can terminate this wallet',
        );
      }
      if (!new Prisma.Decimal(wallet.balance).equals(0)) {
        throw new BadRequestException(
          'Cannot terminate group wallet while funds remain. Withdraw or disburse the remaining balance to ₱0.00 first.',
        );
      }
      const pending = await tx.withdrawalRequest.findFirst({
        where: { groupId: id, status: 'pending' },
        select: { id: true },
      });
      if (pending) {
        throw new BadRequestException(
          'Cannot terminate a group wallet with pending withdrawal requests',
        );
      }
      await tx.groupWallet.update({
        where: { id },
        data: { status: 'archived' },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: 'TERMINATE_GROUP_WALLET',
        entityType: 'GroupWallet',
        entityId: id,
        details: { balance: '0.00' },
      });
      return { terminated: true };
    });
    if (!wallet) throw new NotFoundException('Group wallet not found');

    const [contributions, withdrawals] = await Promise.all([
      this.prisma.transaction.aggregate({
        where: { groupId: id, type: 'contribution', status: 'success' },
        _sum: { amount: true },
      }),
      this.prisma.transaction.aggregate({
        where: {
          groupId: id,
          type: {
            in: [
              'group_cash_out',
              'group_withdrawal_credit',
              'group_withdrawal',
              'withdrawal',
            ],
          },
          status: 'success',
        },
        _sum: { amount: true },
      }),
    ]);

    return {
      ...this.withEffectiveApprovals(wallet),
      ownerName: this.userName(wallet.owner),
      totalMembers: wallet._count.members,
      totalContributions: contributions._sum.amount?.toFixed(2) ?? '0.00',
      totalWithdrawals: withdrawals._sum.amount?.toFixed(2) ?? '0.00',
      groupTransactions: wallet.transactions.map((transaction) => ({
        id: transaction.id,
        type: transaction.type,
        amount: transaction.amount.toFixed(2),
        status: transaction.paymentStatus ?? transaction.status,
        referenceNo: transaction.referenceNo,
        createdAt: transaction.createdAt,
        userName: transaction.account
          ? this.userName(transaction.account.user)
          : null,
        purposeOrDescription:
          transaction.withdrawalRequest?.purpose ??
          transaction.contribution?.title ??
          null,
      })),
    };
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.groupWallet.findUnique({
      where: { id },
      include: {
        members: {
          include: {
            user: {
              select: {
                firstName: true,
                lastName: true,
                fullName: true,
                nickname: true,
                program: true,
                yearLevel: true,
                bio: true,
              },
            },
          },
        },
      },
    });
    if (!item) throw new NotFoundException('Group wallet not found');
    if ((item.status ?? 'active').toLowerCase() === 'deleted') {
      throw new NotFoundException('Group wallet not found');
    }
    if (requester.role.toLowerCase() !== 'admin' && !item.members.some((member) => member.userId === requester.id)) {
      throw new ForbiddenException('You must be a wallet member to access this wallet');
    }
    return this.withEffectiveApprovals(item);
  }

  async findPublicMemberProfile(
    groupId: number,
    userId: number,
    requester: AuthenticatedUser,
  ) {
    const requesterMembership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: requester.id } },
      select: { id: true },
    });
    if (!requesterMembership) {
      throw new ForbiddenException('You must be a wallet member to view profiles');
    }
    const targetMembership = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { role: true },
    });
    if (!targetMembership) {
      throw new NotFoundException('Group member not found');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        firstName: true,
        lastName: true,
        fullName: true,
        nickname: true,
        program: true,
        yearLevel: true,
        bio: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return {
      nickname: user.nickname,
      fullName:
        [user.firstName, user.lastName].filter(Boolean).join(' ') ||
        user.fullName,
      program: user.program,
      yearLevel: user.yearLevel,
      bio: user.bio,
      groupRole: targetMembership.role,
    };
  }

  async update(id: number, input: UpdateGroupwalletDto, requester: AuthenticatedUser) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot update group wallets');
    }
    try {
      const updatedWallet = await this.prisma.$transaction(async (tx) => {
        const wallet = await tx.groupWallet.findUnique({
          where: { id },
          include: { members: true },
        });
        if (!wallet) throw new NotFoundException('Group wallet not found');
        if (wallet.status && wallet.status.toLowerCase() !== 'active') {
          throw new ConflictException('Archived group wallets cannot be edited');
        }
        const membership = wallet.members.find(
          (member) => member.userId === requester.id,
        );
        if (
          wallet.ownerId !== requester.id &&
          (!membership ||
            (membership.role?.toLowerCase() ?? '') !== 'admin')
        ) {
          throw new ForbiddenException(
            'Only the wallet owner or group admins can update wallet settings',
          );
        }

        const data = {
          ...(input.name !== undefined && { name: input.name.trim() }),
          ...(input.inviteCode !== undefined && {
            inviteCode: input.inviteCode.trim(),
          }),
          ...(input.approvalsRequired !== undefined && {
            approvalsRequired: input.approvalsRequired,
          }),
        };
        await tx.groupWallet.update({ where: { id }, data });
        await appendAuditEntry(tx, {
          userId: requester.id,
          action: 'UPDATE_GROUP_WALLET',
          entityType: 'GroupWallet',
          entityId: id,
          details: {
            ...(input.name !== undefined && { name: input.name.trim() }),
            ...(input.inviteCode !== undefined && {
              inviteCode: input.inviteCode.trim(),
            }),
            ...(input.approvalsRequired !== undefined && {
              approvalsRequired: input.approvalsRequired,
            }),
          },
        });
        return tx.groupWallet.findUnique({
          where: { id },
          include: { members: true },
        });
      });
      if (!updatedWallet) throw new NotFoundException('Group wallet not found');
      return this.findOne(id, requester);
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group wallet not found');
      throw error;
    }
  }

  async remove(id: number, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot close group wallets');
    }
    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${id} FOR UPDATE`;
      const wallet = await tx.groupWallet.findUnique({
        where: { id },
        select: { id: true, ownerId: true, balance: true, status: true },
      });
      if (!wallet) throw new NotFoundException('Group wallet not found');
      if (wallet.ownerId !== requester.id) {
        throw new ForbiddenException('Only the wallet owner can delete the wallet');
      }
      if ((wallet.status ?? 'active').toLowerCase() !== 'archived') {
        throw new BadRequestException(
          'Only archived group wallets can be deleted',
        );
      }
      if (!new Prisma.Decimal(wallet.balance).equals(0)) {
        throw new BadRequestException(
          'Cannot delete a group wallet that still has a balance',
        );
      }
      const pending = await tx.withdrawalRequest.findFirst({
        where: { groupId: id, status: 'pending' },
        select: { id: true },
      });
      if (pending) {
        throw new BadRequestException(
          'Cannot delete a group wallet with pending withdrawal requests',
        );
      }
      await tx.groupWallet.update({
        where: { id },
        data: { status: 'deleted' },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: 'DELETE_GROUP_WALLET',
        entityType: 'GroupWallet',
        entityId: id,
        details: { status: 'deleted' },
      });
      return { deleted: true };
    });
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }

  private userName(user: {
    nickname?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    fullName: string;
  }) {
    return (
      user.nickname ||
      [user.firstName, user.lastName].filter(Boolean).join(' ') ||
      user.fullName
    );
  }

  private withEffectiveApprovals<
    T extends { approvalsRequired: number; members: unknown[] },
  >(wallet: T) {
    return {
      ...wallet,
      configuredApprovalsRequired: wallet.approvalsRequired,
      approvalsRequired: effectiveApprovalsRequired(
        wallet.approvalsRequired,
        wallet.members.length,
      ),
    };
  }
}
