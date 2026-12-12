import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { AdminService } from './admin.service';

describe('AdminService', () => {
  let service: AdminService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  it('aggregates balances, transaction activity, contribution compliance, and governance', async () => {
    prisma.user.count
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(6)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(2);
    prisma.account.aggregate.mockResolvedValue({
      _sum: { balance: new Prisma.Decimal('100.10') },
    });
    prisma.savingsVault.aggregate.mockResolvedValue({
      _sum: { balance: new Prisma.Decimal('20.20') },
    });
    prisma.groupWallet.aggregate.mockResolvedValue({
      _sum: { balance: new Prisma.Decimal('30.30') },
    });
    prisma.transaction.count.mockResolvedValue(11);
    prisma.transaction.groupBy.mockResolvedValue([
      {
        type: 'cash_in',
        status: 'success',
        paymentStatus: 'COMPLETED',
        _count: { _all: 3 },
        _sum: { amount: new Prisma.Decimal('75.50') },
      },
      {
        type: 'cash_out',
        status: 'pending',
        paymentStatus: 'PENDING',
        _count: { _all: 1 },
        _sum: { amount: new Prisma.Decimal('10.00') },
      },
      {
        type: 'group_withdrawal_credit',
        status: 'success',
        paymentStatus: 'COMPLETED',
        _count: { _all: 1 },
        _sum: { amount: new Prisma.Decimal('20.00') },
      },
      {
        type: 'vault_interest',
        status: 'success',
        paymentStatus: null,
        _count: { _all: 2 },
        _sum: { amount: new Prisma.Decimal('1.15') },
      },
      {
        type: 'contribution_payment',
        status: 'success',
        paymentStatus: 'COMPLETED',
        _count: { _all: 4 },
        _sum: { amount: new Prisma.Decimal('40.00') },
      },
    ]);

    const yesterday = new Date();
    yesterday.setUTCHours(0, 0, 0, 0);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const tomorrow = new Date();
    tomorrow.setUTCHours(0, 0, 0, 0);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    prisma.contributionDue.findMany.mockResolvedValue([
      {
        dueDate: yesterday,
        group: { members: [{ userId: 1 }, { userId: 2 }] },
        payments: [{ userId: 1 }],
      },
      {
        dueDate: tomorrow,
        group: { members: [{ userId: 1 }, { userId: 2 }] },
        payments: [{ userId: 2 }],
      },
    ]);
    prisma.groupWallet.count.mockResolvedValue(3);
    prisma.groupWallet.groupBy.mockResolvedValue([
      { status: 'active', _count: { _all: 2 } },
      { status: 'closed', _count: { _all: 1 } },
    ]);
    prisma.groupMember.count.mockResolvedValue(7);
    prisma.withdrawalRequest.count.mockResolvedValue(2);
    prisma.auditLog.count.mockResolvedValue(54);

    await expect(service.getOverview()).resolves.toEqual({
      users: {
        total: 10,
        activeMembers: 6,
        deactivatedAccounts: 2,
        administrators: 2,
      },
      funds: {
        personalAccountBalances: '100.10',
        savingsVaultBalances: '20.20',
        groupWalletBalances: '30.30',
        totalSystemFunds: '150.60',
      },
      transactions: {
        total: 11,
        statuses: {
          completed: { count: 10, volume: '136.65' },
          pending: { count: 1, volume: '10.00' },
          failed: { count: 0, volume: '0.00' },
        },
        categories: {
          cashIn: { count: 3, volume: '75.50' },
          cashOut: { count: 1, volume: '10.00' },
          deposits: { count: 3, volume: '75.50' },
          withdrawals: { count: 1, volume: '10.00' },
          groupContributions: { count: 4, volume: '40.00' },
          groupWithdrawals: { count: 1, volume: '20.00' },
          savingsVaultActivity: { count: 2, volume: '1.15' },
        },
      },
      contributions: { total: 4, paid: 2, pending: 1, overdue: 1 },
      governance: {
        totalGroupWallets: 3,
        activeGroupWallets: 2,
        archivedGroupWallets: 1,
        averageMembersPerGroup: 2.33,
        pendingWithdrawalRequests: 2,
        totalAuditEvents: 54,
      },
    });
    expect(prisma.transaction.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['type', 'status', 'paymentStatus'],
        _count: { _all: true },
        _sum: { amount: true },
      }),
    );
  });

  it('returns zero-safe funds and percentages inputs for an empty platform', async () => {
    prisma.user.count.mockResolvedValue(0);
    prisma.account.aggregate.mockResolvedValue({ _sum: { balance: null } });
    prisma.savingsVault.aggregate.mockResolvedValue({ _sum: { balance: null } });
    prisma.groupWallet.aggregate.mockResolvedValue({ _sum: { balance: null } });
    prisma.transaction.count.mockResolvedValue(0);
    prisma.transaction.groupBy.mockResolvedValue([]);
    prisma.contributionDue.findMany.mockResolvedValue([]);
    prisma.groupWallet.count.mockResolvedValue(0);
    prisma.groupWallet.groupBy.mockResolvedValue([]);
    prisma.groupMember.count.mockResolvedValue(0);
    prisma.withdrawalRequest.count.mockResolvedValue(0);
    prisma.auditLog.count.mockResolvedValue(0);

    const result = await service.getOverview();

    expect(result.funds).toEqual({
      personalAccountBalances: '0.00',
      savingsVaultBalances: '0.00',
      groupWalletBalances: '0.00',
      totalSystemFunds: '0.00',
    });
    expect(result.governance.averageMembersPerGroup).toBe(0);
    expect(result.contributions).toEqual({
      total: 0,
      paid: 0,
      pending: 0,
      overdue: 0,
    });
  });
});
