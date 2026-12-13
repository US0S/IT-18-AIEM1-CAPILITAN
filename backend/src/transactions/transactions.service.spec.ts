import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { TransactionsService } from './transactions.service';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects direct contributions to archived group wallets', async () => {
    prisma.groupMember.findUnique.mockResolvedValue({ id: 1 });
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 4,
      status: 'archived',
    });

    await expect(
      service.create(
        {
          type: 'contribution',
          amount: 25,
          accountId: 5,
          groupId: 4,
        },
        { id: 21, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toThrow('Archived group wallets cannot accept contributions');
  });

  it('filters a member transaction list to owned accounts and groups', async () => {
    prisma.transaction.findMany.mockResolvedValue([]);

    await expect(
      service.findAll({
        id: 21,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toEqual([]);
    expect(prisma.transaction.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { group: { members: { some: { userId: 21 } } } },
          { account: { userId: 21 } },
          { groupId: null, vault: { userId: 21 } },
        ],
      },
      include: {
        withdrawalRequest: { select: { purpose: true } },
        contribution: { select: { title: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('returns all transaction records with user and group context for administrators', async () => {
    prisma.transaction.findMany.mockResolvedValue([]);

    await expect(
      service.findAll({
        id: 1,
        email: 'admin@example.com',
        role: 'ADMIN',
      }),
    ).resolves.toEqual([]);
    expect(prisma.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: undefined,
        include: expect.objectContaining({
          account: expect.any(Object),
          group: { select: { id: true, name: true } },
        }),
        orderBy: { createdAt: 'desc' },
      }),
    );
  });

  it('filters and paginates administrator ledger queries', async () => {
    prisma.transaction.findMany.mockResolvedValue([{ id: 21 }]);
    prisma.transaction.count.mockResolvedValue(31);

    await expect(
      service.findAll(
        { id: 1, email: 'admin@example.com', role: 'admin' },
        {
          page: '2',
          limit: '15',
          search: 'Ada',
          type: 'cash_in',
          status: 'COMPLETED',
          scope: 'PERSONAL',
        },
      ),
    ).resolves.toEqual({
      items: [{ id: 21 }],
      total: 31,
      page: 2,
      limit: 15,
      totalPages: 3,
    });

    const query = prisma.transaction.findMany.mock.calls[0]?.[0] as {
      where: { AND: Array<Record<string, unknown>> };
      skip: number;
      take: number;
    };
    expect(query.skip).toBe(15);
    expect(query.take).toBe(15);
    expect(query.where.AND).toEqual(
      expect.arrayContaining([
        { type: { contains: 'cash_in', mode: 'insensitive' } },
        { groupId: null },
        {
          OR: [
            { paymentStatus: 'COMPLETED' },
            { paymentStatus: null, status: 'success' },
          ],
        },
      ]),
    );
    expect(prisma.transaction.count).toHaveBeenCalledWith({
      where: query.where,
    });
  });

  it('returns normalized personal transaction details for the owner', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 8,
      type: 'cash_in',
      amount: { toFixed: () => '125.00' },
      status: 'success',
      paymentStatus: 'COMPLETED',
      accountId: 4,
      groupId: null,
      vaultId: null,
      referenceNo: 'CI-8',
      idempotencyKey: 'cash-in-key',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      paymentChannel: 'GCASH',
      payoutChannel: null,
      providerId: 'inv-8',
      statusNote: null,
      account: { userId: 21, accountNumber: 'NB-0008' },
      group: null,
      vault: null,
      withdrawalRequest: null,
      contribution: null,
    });

    await expect(
      service.findOneDetail(8, {
        id: 21,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject({
      id: 8,
      scope: 'PERSONAL',
      type: 'DEPOSIT',
      amount: '125.00',
      status: 'COMPLETED',
      accountNumber: 'NB-0008',
      externalReference: 'inv-8',
      paymentChannel: 'GCASH',
    });
  });

  it('does not expose transaction details to a non-owner', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 8,
      type: 'cash_in',
      amount: { toFixed: () => '125.00' },
      status: 'success',
      paymentStatus: null,
      accountId: 4,
      groupId: null,
      vaultId: null,
      account: { userId: 22, accountNumber: 'NB-0008' },
      group: null,
      vault: null,
      withdrawalRequest: null,
      contribution: null,
    });

    await expect(
      service.findOneDetail(8, {
        id: 21,
        email: 'member@example.com',
        role: 'member',
      }),
    ).rejects.toThrow('You can only view your own transactions');
  });

  it('allows a group member to inspect group details without exposing another member account number', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 9,
      type: 'group_withdrawal_credit',
      amount: { toFixed: () => '500.00' },
      status: 'success',
      paymentStatus: 'COMPLETED',
      accountId: 4,
      groupId: 6,
      vaultId: null,
      referenceNo: 'GWC-9',
      idempotencyKey: 'group-credit-key',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
      paymentChannel: null,
      payoutChannel: null,
      providerId: null,
      account: { userId: 22, accountNumber: 'NB-OTHER' },
      group: {
        name: 'Student Council',
        members: [{ userId: 21 }],
      },
      vault: null,
      withdrawalRequest: { purpose: 'Approved expense' },
      contribution: null,
    });

    await expect(
      service.findOneDetail(9, {
        id: 21,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject({
      scope: 'GROUP',
      type: 'GROUP_WITHDRAWAL',
      accountOrWalletName: 'Student Council',
      accountNumber: null,
      purposeOrDescription: 'Approved expense',
    });
  });

  it('allows the credited account owner to inspect a group withdrawal', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 12,
      type: 'group_withdrawal_credit',
      amount: { toFixed: () => '100.00' },
      status: 'success',
      paymentStatus: 'COMPLETED',
      accountId: 5,
      groupId: 6,
      vaultId: null,
      referenceNo: 'GW-test',
      idempotencyKey: 'group-withdrawal-12',
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
      paymentChannel: null,
      payoutChannel: null,
      providerId: null,
      account: { userId: 21, accountNumber: 'NB-0021' },
      group: { name: 'Student Council', members: [] },
      vault: null,
      withdrawalRequest: { purpose: 'Approved expense' },
      contribution: null,
    });

    await expect(
      service.findOneDetail(12, {
        id: 21,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject({
      scope: 'GROUP',
      type: 'GROUP_WITHDRAWAL',
      accountOrWalletName: 'Student Council',
      accountNumber: 'NB-0021',
      purposeOrDescription: 'Approved expense',
      referenceNo: 'GW-test',
      status: 'COMPLETED',
    });
  });

  it('includes user and group metadata in transaction details for administrators', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 16,
      type: 'group_withdrawal',
      amount: { toFixed: () => '100.00' },
      status: 'success',
      paymentStatus: 'COMPLETED',
      accountId: 5,
      groupId: 6,
      vaultId: null,
      referenceNo: 'GW-admin-view',
      idempotencyKey: 'group-withdrawal-admin-view',
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
      paymentChannel: null,
      payoutChannel: null,
      providerId: null,
      account: {
        userId: 21,
        accountNumber: 'NB-0021',
        user: {
          fullName: 'Member Name',
          firstName: 'Member',
          lastName: 'Name',
          nickname: null,
          email: 'member@example.com',
        },
      },
      group: {
        id: 6,
        name: 'Student Council',
        members: [],
      },
      vault: null,
      withdrawalRequest: { purpose: 'Approved expense' },
      contribution: null,
    });

    await expect(
      service.findOneDetail(16, {
        id: 1,
        email: 'admin@example.com',
        role: 'ADMIN',
      }),
    ).resolves.toMatchObject({
      type: 'GROUP_WITHDRAWAL',
      userName: 'Member Name',
      groupName: 'Student Council',
      accountNumber: 'NB-0021',
      purposeOrDescription: 'Approved expense',
    });
  });

  it('does not allow ledger transactions to be edited or deleted', () => {
    expect(() => service.update(1, {})).toThrow(
      'Ledger transactions are immutable',
    );
    expect(() => service.remove(1)).toThrow(
      'Ledger transactions are immutable',
    );
  });
});
