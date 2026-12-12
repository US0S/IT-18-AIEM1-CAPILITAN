
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  // Calculate monetary totals using Prisma Decimal
  private sumAmounts(
    records: { amount: Prisma.Decimal }[],
  ) {
    return records.reduce(
      (total, record) => total.plus(record.amount),
      new Prisma.Decimal(0),
    ).toFixed(2);
  }

  // ========================================
  // PERSONAL FINANCIAL REPORT
  // ========================================

  async getPersonalReport(
    requester: AuthenticatedUser,
  ) {
    const user = await this.prisma.user.findUnique({
      where: {
        id: requester.id,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Retrieve personal accounts
    const accounts = await this.prisma.account.findMany({
      where: {
        userId: requester.id,
      },
      select: {
        id: true,
        balance: true,
        status: true,
      },
    });

    // Retrieve transactions linked to user's accounts
    const transactions =
      await this.prisma.transaction.findMany({
        where: {
          account: {
            userId: requester.id,
          },
        },
        select: {
          id: true,
          referenceNo: true,
          type: true,
          amount: true,
          status: true,
          paymentStatus: true,
          groupId: true,
          createdAt: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

    const successfulTransactions =
      transactions.filter(
        transaction =>
          transaction.status === 'success',
      );

    // Personal deposits
    const deposits = successfulTransactions.filter(
      transaction =>
        transaction.type === 'cash_in' &&
        transaction.groupId === null,
    );

    // Personal withdrawals
    const withdrawals = successfulTransactions.filter(
      transaction =>
        transaction.type === 'cash_out' &&
        transaction.groupId === null,
    );

    // Contributions paid to group wallets
    const contributions =
      successfulTransactions.filter(
        transaction =>
          transaction.type === 'contribution',
      );

    // Approved funds received from group wallets
    const groupCredits =
      successfulTransactions.filter(
        transaction =>
          transaction.type === 'group_withdrawal_credit',
      );

    // Total balance of active personal accounts
    const availableBalance = accounts
      .filter(account => account.status === 'active')
      .reduce(
        (total, account) =>
          total.plus(account.balance),
        new Prisma.Decimal(0),
      )
      .toFixed(2);

    return {
      reportTitle: 'Personal Financial Report',
      generatedAt: new Date(),

      user,

      summary: {
        availableBalance,

        totalDeposits:
          this.sumAmounts(deposits),

        totalWithdrawals:
          this.sumAmounts(withdrawals),

        totalGroupContributions:
          this.sumAmounts(contributions),

        totalGroupWithdrawalCredits:
          this.sumAmounts(groupCredits),

        totalTransactions:
          transactions.length,

        successfulTransactions:
          successfulTransactions.length,

        pendingTransactions:
          transactions.filter(
            transaction =>
              transaction.status === 'pending',
          ).length,

        failedTransactions:
          transactions.filter(
            transaction =>
              transaction.status === 'failed',
          ).length,

        voidedTransactions:
          transactions.filter(
            transaction =>
              transaction.status === 'voided',
          ).length,
      },

      transactions,
    };
  }

  // ========================================
  // GROUP WALLET FINANCIAL REPORT
  // ========================================

  async getGroupReport(
    groupId: number,
    requester: AuthenticatedUser,
  ) {
    const group =
      await this.prisma.groupWallet.findUnique({
        where: {
          id: groupId,
        },
        select: {
          id: true,
          name: true,
          ownerId: true,
          balance: true,
          status: true,
          createdAt: true,
          approvalsRequired: true,

          owner: {
            select: {
              id: true,
              fullName: true,
            },
          },

          members: {
            select: {
              id: true,
              userId: true,
              role: true,
              joinedAt: true,

              user: {
                select: {
                  fullName: true,
                },
              },
            },
          },
        },
      });

    if (!group) {
      throw new NotFoundException(
        'Group wallet not found',
      );
    }

    // Check group membership
    const isMember = group.members.some(
      member => member.userId === requester.id,
    );

    const isAdmin =
      requester.role.toLowerCase() === 'admin';

    if (!isMember && !isAdmin) {
      throw new ForbiddenException(
        'You are not authorized to access this report',
      );
    }

    // Retrieve group transactions
    const transactions =
      await this.prisma.transaction.findMany({
        where: {
          groupId,
        },
        select: {
          id: true,
          referenceNo: true,
          type: true,
          amount: true,
          status: true,
          paymentStatus: true,
          createdAt: true,
          withdrawalRequestId: true,

          account: {
            select: {
              user: {
                select: {
                  fullName: true,
                },
              },
            },
          },

          contribution: {
            select: {
              title: true,
            },
          },

          withdrawalRequest: {
            select: {
              purpose: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

    const successfulTransactions =
      transactions.filter(
        transaction =>
          transaction.status === 'success',
      );

    const contributions =
      successfulTransactions.filter(
        transaction =>
          transaction.type === 'contribution',
      );

    // Group withdrawals credited to personal wallets
    const withdrawals =
      successfulTransactions.filter(
        transaction =>
          transaction.type === 'group_withdrawal_credit',
      );

    // Retrieve withdrawal requests
    const withdrawalRequests =
      await this.prisma.withdrawalRequest.findMany({
        where: {
          groupId,
        },
        select: {
          id: true,
          amount: true,
          purpose: true,
          status: true,
          createdAt: true,

          requester: {
            select: {
              fullName: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

    // Retrieve contribution dues and payments
    const dues =
      await this.prisma.contributionDue.findMany({
        where: {
          groupId,
        },
        select: {
          id: true,
          title: true,
          amount: true,
          dueDate: true,

          payments: {
            select: {
              userId: true,
              paidAt: true,
            },
          },
        },
        orderBy: {
          dueDate: 'asc',
        },
      });

    const contributionSummary = dues.map(due => {
      const paidMembers = group.members.filter(
        member =>
          due.payments.some(
            payment =>
              payment.userId === member.userId,
          ),
      );

      const unpaidMembers = group.members.filter(
        member =>
          !due.payments.some(
            payment =>
              payment.userId === member.userId,
          ),
      );

      return {
        id: due.id,
        title: due.title,
        amount: due.amount.toFixed(2),
        dueDate: due.dueDate,

        paidMembers: paidMembers.length,
        unpaidMembers: unpaidMembers.length,

        remainingAmount: due.amount
          .mul(unpaidMembers.length)
          .toFixed(2),
      };
    });

    return {
      reportTitle: 'Group Wallet Financial Report',
      generatedAt: new Date(),

      group: {
        id: group.id,
        name: group.name,
        ownerName: group.owner.fullName,
        status: group.status,
        createdAt: group.createdAt,
        totalMembers: group.members.length,
        configuredApprovalsRequired:
          group.approvalsRequired,
      },

      summary: {
        availableBalance:
          group.balance.toFixed(2),

        totalContributions:
          this.sumAmounts(contributions),

        totalWithdrawals:
          this.sumAmounts(withdrawals),

        totalTransactions:
          transactions.length,

        pendingWithdrawalRequests:
          withdrawalRequests.filter(
            request =>
              request.status === 'pending',
          ).length,

        approvedWithdrawalRequests:
          withdrawalRequests.filter(
            request =>
              request.status === 'approved',
          ).length,

        rejectedWithdrawalRequests:
          withdrawalRequests.filter(
            request =>
              request.status === 'rejected',
          ).length,
      },

      members: group.members,
      contributionSummary,
      withdrawalRequests,
      transactions,
    };
  }
}
