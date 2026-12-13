import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuthenticatedUser } from '../auth/auth.types';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { PrismaService } from '../prisma/prisma.service';
import { CreateContributiondueDto } from './dto/create-contributiondue.dto';
import { PayContributiondueDto } from './dto/pay-contributiondue.dto';
import { UpdateContributiondueDto } from './dto/update-contributiondue.dto';

@Injectable()
export class ContributionduesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateContributiondueDto, requester: AuthenticatedUser) {
    const wallet = await this.prisma.groupWallet.findUnique({
      where: { id: input.groupId },
    });
    if (!wallet) throw new NotFoundException('Group wallet not found');
    if (wallet.status && wallet.status.toLowerCase() !== 'active') {
      throw new ConflictException('Archived group wallets cannot create contribution dues');
    }
    await this.assertManager(input.groupId, requester, wallet.ownerId);
    return this.prisma.contributionDue.create({
      data: {
        groupId: input.groupId,
        title: input.title.trim(),
        amount: input.amount,
        dueDate: new Date(input.dueDate),
        createdBy: requester.id,
      },
    });
  }

  findAll(requester: AuthenticatedUser) {
    return this.prisma.contributionDue.findMany({
      where:
        requester.role === 'admin'
          ? undefined
          : { group: { members: { some: { userId: requester.id } } } },
      orderBy: { dueDate: 'asc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.contributionDue.findUnique({
      where: { id },
    });
    if (!item) throw new NotFoundException('Contribution due not found');
    await this.assertMember(item.groupId, requester);
    return item;
  }

  async status(groupId: number, requester: AuthenticatedUser) {
    const group = await this.prisma.groupWallet.findUnique({
      where: { id: groupId },
      include: {
        members: { select: { userId: true } },
        contributionDues: {
          include: { payments: { select: { userId: true, paidAt: true } } },
          orderBy: { dueDate: 'asc' },
        },
      },
    });
    if (!group) throw new NotFoundException('Group wallet not found');
    await this.assertMember(groupId, requester);
    return {
      groupId,
      dues: group.contributionDues.map((due) => {
        const paidByUserId = new Set(due.payments.map((payment) => payment.userId));
        const overdue = due.dueDate < this.startOfToday();
        return {
          id: due.id,
          title: due.title,
          amount: due.amount,
          dueDate: due.dueDate,
          members: group.members.map((member) => ({
            userId: member.userId,
            status: paidByUserId.has(member.userId)
              ? 'PAID'
              : overdue
                ? 'OVERDUE'
                : 'PENDING',
          })),
        };
      }),
    };
  }

  async pay(
    id: number,
    input: PayContributiondueDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot pay member dues');
    }
    const key = this.requireIdempotencyKey(idempotencyKey);
    const due = await this.prisma.contributionDue.findUnique({
      where: { id },
    });
    if (!due) throw new NotFoundException('Contribution due not found');
    const wallet = await this.prisma.groupWallet.findUnique({
      where: { id: due.groupId },
      select: { id: true, status: true },
    });
    if (!wallet) throw new NotFoundException('Group wallet not found');
    if (wallet.status.toLowerCase() !== 'active') {
      throw new ConflictException(
        'Archived group wallets cannot accept contribution payments',
      );
    }
    await this.assertMember(due.groupId, requester);
    const account = await this.prisma.account.findUnique({
      where: { id: input.accountId },
    });
    if (
      !account ||
      (account.userId !== requester.id && requester.role !== 'admin')
    ) {
      throw new ForbiddenException('You can only pay from your own account');
    }
    const payerMembership = await this.prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId: due.groupId, userId: account.userId },
      },
    });
    if (!payerMembership) {
      throw new ForbiddenException(
        'The account owner must be a wallet member to pay this contribution',
      );
    }
    const prior = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (prior) {
      return this.assertPaymentReplay(
        prior,
        id,
        input.accountId,
        new Prisma.Decimal(due.amount),
      );
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "contribution_dues" WHERE "id" = ${id} FOR UPDATE`;
        const due = await tx.contributionDue.findUnique({ where: { id } });
        if (!due) throw new NotFoundException('Contribution due not found');
        const wallet = await tx.groupWallet.findUnique({
          where: { id: due.groupId },
          select: { status: true },
        });
        if (!wallet) throw new NotFoundException('Group wallet not found');
        if (wallet.status.toLowerCase() !== 'active') {
          throw new ConflictException(
            'Archived group wallets cannot accept contribution payments',
          );
        }
        await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${input.accountId} FOR UPDATE`;
        const account = await tx.account.findUnique({
          where: { id: input.accountId },
        });
        if (
          !account ||
          (account.userId !== requester.id && requester.role !== 'admin')
        ) {
          throw new ForbiddenException(
            'You can only pay from your own account',
          );
        }
        if (account.status !== 'active') {
          throw new BadRequestException('Account is not active');
        }
        const membership = await tx.groupMember.findUnique({
          where: {
            groupId_userId: { groupId: due.groupId, userId: account.userId },
          },
        });
        if (!membership) {
          throw new ForbiddenException(
            'You must be a wallet member to pay this contribution',
          );
        }
        const alreadyPaid = await tx.contributionPayment.findUnique({
          where: { dueId_userId: { dueId: id, userId: account.userId } },
        });
        if (alreadyPaid) {
          throw new ConflictException(
            'This contribution due has already been paid',
          );
        }
        const amount = new Prisma.Decimal(due.amount);
        if (account.balance.lt(amount)) {
          throw new BadRequestException('Insufficient account balance');
        }
        await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${due.groupId} FOR UPDATE`;
        await tx.account.update({
          where: { id: account.id },
          data: { balance: { decrement: amount } },
        });
        await tx.groupWallet.update({
          where: { id: due.groupId },
          data: { balance: { increment: amount } },
        });
        const transaction = await tx.transaction.create({
          data: {
            type: 'contribution_payment',
            amount,
            status: 'success',
            paymentStatus: PaymentStatus.COMPLETED,
            accountId: account.id,
            groupId: due.groupId,
            contributionId: due.id,
            idempotencyKey: key,
            referenceNo: `CD-${randomUUID()}`,
          },
        });
        await tx.contributionPayment.create({
          data: {
            dueId: id,
            userId: account.userId,
            transactionId: transaction.id,
          },
        });
        await appendAuditEntry(tx, {
          userId: requester.id,
          action: 'contribution_due.paid',
          entityType: 'ContributionDue',
          entityId: id,
          details: {
            transactionId: transaction.id,
            amount: amount.toFixed(2),
          },
        });
        return transaction;
      });
    } catch (error) {
      if (!this.isCode(error, 'P2002')) throw error;
      const replay = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: key },
      });
      if (replay) {
        return this.assertPaymentReplay(
          replay,
          id,
          input.accountId,
          new Prisma.Decimal(due.amount),
        );
      }
      throw new ConflictException(
        'This contribution due has already been paid',
      );
    }
  }

  async update(
    id: number,
    input: UpdateContributiondueDto,
    requester: AuthenticatedUser,
  ) {
    const current = await this.findDue(id);
    await this.assertManager(current.groupId, requester, current.group.ownerId);
    if (
      current.payments.length > 0 &&
      (input.amount !== undefined || input.dueDate !== undefined)
    ) {
      throw new ConflictException(
        'The amount and due date cannot change after a payment is recorded',
      );
    }
    try {
      return await this.prisma.contributionDue.update({
        where: { id },
        data: {
          ...(input.title !== undefined && { title: input.title.trim() }),
          ...(input.amount !== undefined && { amount: input.amount }),
          ...(input.dueDate !== undefined && {
            dueDate: new Date(input.dueDate),
          }),
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Contribution due not found');
      throw error;
    }
  }

  async remove(id: number, requester: AuthenticatedUser) {
    const current = await this.findDue(id);
    await this.assertManager(current.groupId, requester, current.group.ownerId);
    if (current.payments.length > 0) {
      throw new ConflictException(
        'Contribution dues with recorded payments cannot be deleted',
      );
    }
    try {
      return await this.prisma.contributionDue.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025'))
        throw new NotFoundException('Contribution due not found');
      throw error;
    }
  }

  private async findDue(id: number) {
    const due = await this.prisma.contributionDue.findUnique({
      where: { id },
      include: {
        group: { select: { ownerId: true } },
        payments: { select: { id: true } },
      },
    });
    if (!due) throw new NotFoundException('Contribution due not found');
    return due;
  }

  private async assertMember(groupId: number, requester: AuthenticatedUser) {
    if (requester.role === 'admin') return;
    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: requester.id } },
      select: { id: true },
    });
    if (!member) {
      throw new ForbiddenException(
        'You must be a wallet member to view this due',
      );
    }
  }

  private async assertManager(
    groupId: number,
    requester: AuthenticatedUser,
    ownerId: number,
  ) {
    if (requester.role === 'admin') {
      throw new ForbiddenException(
        'Administrators cannot manage group contribution dues',
      );
    }
    if (ownerId === requester.id) return;
    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: requester.id } },
      select: { role: true },
    });
    if (!member || !['owner', 'admin'].includes(member.role?.toLowerCase() ?? '')) {
      throw new ForbiddenException(
        'Only the wallet owner or group admins can manage contribution dues',
      );
    }
  }

  private assertPaymentReplay(
    transaction: {
      type: string;
      contributionId: number | null;
      accountId: number | null;
      amount: Prisma.Decimal;
    },
    dueId: number,
    accountId: number,
    amount: Prisma.Decimal,
  ) {
    if (
      transaction.type !== 'contribution_payment' ||
      transaction.contributionId !== dueId ||
      transaction.accountId !== accountId ||
      !transaction.amount.equals(amount)
    ) {
      throw new ConflictException(
        'Idempotency-Key was already used for a different operation',
      );
    }
    return transaction;
  }

  private requireIdempotencyKey(key: string | undefined) {
    if (!key || key.length > 100) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required',
      );
    }
    return key;
  }

  private startOfToday() {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return today;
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
