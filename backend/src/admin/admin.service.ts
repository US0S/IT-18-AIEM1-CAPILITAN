import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type SummaryStatus = 'completed' | 'pending' | 'failed';
type SummaryCategory =
  | 'cashIn'
  | 'cashOut'
  | 'deposits'
  | 'withdrawals'
  | 'groupContributions'
  | 'groupWithdrawals'
  | 'savingsVaultActivity';

interface AmountCount {
  count: number;
  volume: Prisma.Decimal;
}

const CATEGORY_TYPES: Record<SummaryCategory, readonly string[]> = {
  cashIn: ['cash_in', 'deposit', 'cash_in'.toUpperCase(), 'deposit'.toUpperCase()],
  cashOut: ['cash_out', 'account_withdrawal', 'cash_out'.toUpperCase(), 'account_withdrawal'.toUpperCase()],
  deposits: ['cash_in', 'deposit', 'CASH_IN', 'DEPOSIT'],
  withdrawals: ['cash_out', 'account_withdrawal', 'CASH_OUT', 'ACCOUNT_WITHDRAWAL'],
  groupContributions: ['contribution', 'contribution_payment'],
  groupWithdrawals: [
    'group_cash_out',
    'group_withdrawal_credit',
    'group_withdrawal',
    'withdrawal',
  ],
  savingsVaultActivity: ['vault_deposit', 'vault_withdrawal', 'vault_interest'],
};

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    const [
      totalUsers,
      activeMembers,
      deactivatedAccounts,
      administrators,
      personalBalanceAggregate,
      savingsBalanceAggregate,
      groupBalanceAggregate,
      totalTransactions,
      transactionGroups,
      dues,
      totalGroups,
      groupStatusGroups,
      totalGroupMembers,
      pendingWithdrawalRequests,
      totalAuditEvents,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({
        where: { isActive: true, role: { not: 'admin' } },
      }),
      this.prisma.user.count({ where: { isActive: false } }),
      this.prisma.user.count({ where: { role: 'admin' } }),
      this.prisma.account.aggregate({ _sum: { balance: true } }),
      this.prisma.savingsVault.aggregate({ _sum: { balance: true } }),
      this.prisma.groupWallet.aggregate({ _sum: { balance: true } }),
      this.prisma.transaction.count(),
      this.prisma.transaction.groupBy({
        by: ['type', 'status', 'paymentStatus'],
        _count: { _all: true },
        _sum: { amount: true },
      }),
      this.prisma.contributionDue.findMany({
        select: {
          dueDate: true,
          group: {
            select: { members: { select: { userId: true } } },
          },
          payments: { select: { userId: true } },
        },
      }),
      this.prisma.groupWallet.count(),
      this.prisma.groupWallet.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.groupMember.count(),
      this.prisma.withdrawalRequest.count({ where: { status: 'pending' } }),
      this.prisma.auditLog.count(),
    ]);

    const personalBalances = this.decimal(
      personalBalanceAggregate._sum.balance,
    );
    const savingsVaultBalances = this.decimal(
      savingsBalanceAggregate._sum.balance,
    );
    const groupWalletBalances = this.decimal(groupBalanceAggregate._sum.balance);

    const transactionStatuses: Record<SummaryStatus, AmountCount> = {
      completed: this.emptyAmountCount(),
      pending: this.emptyAmountCount(),
      failed: this.emptyAmountCount(),
    };
    const categories: Record<SummaryCategory, AmountCount> = {
      cashIn: this.emptyAmountCount(),
      cashOut: this.emptyAmountCount(),
      deposits: this.emptyAmountCount(),
      withdrawals: this.emptyAmountCount(),
      groupContributions: this.emptyAmountCount(),
      groupWithdrawals: this.emptyAmountCount(),
      savingsVaultActivity: this.emptyAmountCount(),
    };

    for (const row of transactionGroups) {
      const count = row._count._all;
      const amount = this.decimal(row._sum.amount);
      const status = this.normalizedStatus(row.status, row.paymentStatus);
      if (status) this.addAmountCount(transactionStatuses[status], count, amount);

      for (const [category, types] of Object.entries(CATEGORY_TYPES) as [
        SummaryCategory,
        readonly string[],
      ][]) {
        if (types.includes(row.type.toLowerCase())) {
          this.addAmountCount(categories[category], count, amount);
        }
      }
    }

    const contributionCompliance = this.contributionCompliance(dues);
    const activeGroupWallets = groupStatusGroups
      .filter((group) => group.status.toLowerCase() === 'active')
      .reduce((total, group) => total + group._count._all, 0);

    return {
      users: {
        total: totalUsers,
        activeMembers,
        deactivatedAccounts,
        administrators,
      },
      funds: {
        personalAccountBalances: this.money(personalBalances),
        savingsVaultBalances: this.money(savingsVaultBalances),
        groupWalletBalances: this.money(groupWalletBalances),
        totalSystemFunds: this.money(
          personalBalances.add(savingsVaultBalances).add(groupWalletBalances),
        ),
      },
      transactions: {
        total: totalTransactions,
        statuses: {
          completed: this.toAmountCount(transactionStatuses.completed),
          pending: this.toAmountCount(transactionStatuses.pending),
          failed: this.toAmountCount(transactionStatuses.failed),
        },
        categories: {
          cashIn: this.toAmountCount(categories.cashIn),
          cashOut: this.toAmountCount(categories.cashOut),
          deposits: this.toAmountCount(categories.deposits),
          withdrawals: this.toAmountCount(categories.withdrawals),
          groupContributions: this.toAmountCount(
            categories.groupContributions,
          ),
          groupWithdrawals: this.toAmountCount(categories.groupWithdrawals),
          savingsVaultActivity: this.toAmountCount(
            categories.savingsVaultActivity,
          ),
        },
      },
      contributions: contributionCompliance,
      governance: {
        totalGroupWallets: totalGroups,
        activeGroupWallets,
        archivedGroupWallets: totalGroups - activeGroupWallets,
        averageMembersPerGroup:
          totalGroups === 0
            ? 0
            : Number((totalGroupMembers / totalGroups).toFixed(2)),
        pendingWithdrawalRequests,
        totalAuditEvents,
      },
    };
  }

  private contributionCompliance(
    dues: Array<{
      dueDate: Date;
      group: { members: Array<{ userId: number }> };
      payments: Array<{ userId: number }>;
    }>,
  ) {
    const result = { total: 0, paid: 0, pending: 0, overdue: 0 };
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    for (const due of dues) {
      const paidUserIds = new Set(due.payments.map((payment) => payment.userId));
      const isOverdue = due.dueDate < today;
      for (const member of due.group.members) {
        result.total += 1;
        if (paidUserIds.has(member.userId)) {
          result.paid += 1;
        } else if (isOverdue) {
          result.overdue += 1;
        } else {
          result.pending += 1;
        }
      }
    }

    return result;
  }

  private normalizedStatus(
    status: string,
    paymentStatus: string | null,
  ): SummaryStatus | null {
    const effectiveStatus = (paymentStatus ?? status).toLowerCase();
    if (effectiveStatus === 'completed' || effectiveStatus === 'success') {
      return 'completed';
    }
    if (effectiveStatus === 'pending') return 'pending';
    if (effectiveStatus === 'failed') return 'failed';
    return null;
  }

  private emptyAmountCount(): AmountCount {
    return { count: 0, volume: new Prisma.Decimal(0) };
  }

  private addAmountCount(
    target: AmountCount,
    count: number,
    amount: Prisma.Decimal,
  ) {
    target.count += count;
    target.volume = target.volume.add(amount);
  }

  private decimal(value: Prisma.Decimal | null | undefined) {
    return value ? new Prisma.Decimal(value) : new Prisma.Decimal(0);
  }

  private money(value: Prisma.Decimal) {
    return value.toDecimalPlaces(2).toFixed(2);
  }

  private toAmountCount(value: AmountCount) {
    return { count: value.count, volume: this.money(value.volume) };
  }
}
