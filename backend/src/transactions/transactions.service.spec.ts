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
      orderBy: { createdAt: 'desc' },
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
      type: 'CASH_IN',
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

  it('does not allow ledger transactions to be edited or deleted', () => {
    expect(() => service.update(1, {})).toThrow(
      'Ledger transactions are immutable',
    );
    expect(() => service.remove(1)).toThrow(
      'Ledger transactions are immutable',
    );
  });
});
