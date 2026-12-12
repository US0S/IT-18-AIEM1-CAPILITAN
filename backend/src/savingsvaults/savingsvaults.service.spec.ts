import { BadRequestException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Prisma, type SavingsVault } from '../generated/prisma/client';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { PrismaService } from '../prisma/prisma.service';
import { SavingsvaultsService } from './savingsvaults.service';

describe('SavingsvaultsService', () => {
  let prisma: ReturnType<typeof createMockPrismaService>;
  let service: SavingsvaultsService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new SavingsvaultsService(prisma as unknown as PrismaService);
  });

  it('requires savings access verification before vault operations', () => {
    expect(() =>
      service.assertSavingsAccess(
        { id: 7, email: 'member@example.com', role: 'member' },
        undefined,
      ),
    ).toThrow('Savings vault access verification is required.');
  });

  it('automatically accrues interest for active non-empty vaults when listing them', async () => {
    const now = new Date();
    const vaults = [
      {
        id: 3,
        userId: 7,
        name: 'Emergency fund',
        balance: new Prisma.Decimal(20),
        interestRate: new Prisma.Decimal('0.0625'),
        status: 'active',
        lastAccruedAt: now,
        createdAt: now,
      },
      {
        id: 4,
        userId: 7,
        name: 'Closed fund',
        balance: new Prisma.Decimal(20),
        interestRate: new Prisma.Decimal('0.0625'),
        status: 'closed',
        lastAccruedAt: now,
        createdAt: now,
      },
      {
        id: 5,
        userId: 7,
        name: 'Empty fund',
        balance: new Prisma.Decimal(0),
        interestRate: new Prisma.Decimal('0.0625'),
        status: 'active',
        lastAccruedAt: now,
        createdAt: now,
      },
    ] satisfies SavingsVault[];
    const requester = {
      id: 7,
      email: 'member@example.com',
      role: 'member',
    } as const;
    prisma.savingsVault.findMany
      .mockResolvedValueOnce(vaults)
      .mockResolvedValueOnce(vaults);
    const accrueInterest = jest
      .spyOn(service, 'accrueInterest')
      .mockImplementation(async (_id, _key, _requester) => ({
        transactionId: null,
        interestEarned: '0.00',
        daysAccrued: 0,
        vault: vaults[0],
      }));

    await expect(service.findAll(requester)).resolves.toEqual(vaults);

    expect(accrueInterest).toHaveBeenCalledTimes(1);
    expect(accrueInterest).toHaveBeenCalledWith(
      3,
      expect.stringMatching(/^AUTO-INTEREST-3-/),
      requester,
    );
  });

  it('moves a deposit from the member account into the vault atomically', async () => {
    prisma.savingsVault.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      balance: new Prisma.Decimal(20),
      status: 'active',
    });
    prisma.account.findUnique.mockResolvedValue({
      id: 4,
      userId: 7,
      status: 'active',
      balance: new Prisma.Decimal(100),
    });
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.transaction.create.mockResolvedValue({
      id: 9,
      accountId: 4,
      vaultId: 3,
      type: 'vault_deposit',
    });

    await service.moveFunds(
      3,
      4,
      30,
      'vault-deposit-key',
      { id: 7, email: 'member@example.com', role: 'member' },
      'deposit',
    );

    expect(prisma.savingsVault.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { balance: { increment: new Prisma.Decimal(30) } },
    });
    expect(prisma.account.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { balance: { decrement: new Prisma.Decimal(30) } },
    });
  });

  it('rejects a withdrawal that would overdraw the vault', async () => {
    prisma.savingsVault.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      balance: new Prisma.Decimal(20),
      status: 'active',
    });
    prisma.account.findUnique.mockResolvedValue({
      id: 4,
      userId: 7,
      status: 'active',
      balance: new Prisma.Decimal(100),
    });
    prisma.transaction.findUnique.mockResolvedValue(null);

    await expect(
      service.moveFunds(
        3,
        4,
        30,
        'vault-withdraw-key',
        { id: 7, email: 'member@example.com', role: 'member' },
        'withdraw',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.savingsVault.update).not.toHaveBeenCalled();
  });

  it('creates new vaults with the standard four-decimal annual rate', async () => {
    prisma.savingsVault.count.mockResolvedValue(0);
    prisma.savingsVault.create.mockResolvedValue({ id: 12 });

    await service.create(
      { name: 'Emergency fund' },
      { id: 7, email: 'member@example.com', role: 'member' },
    );

    expect(prisma.savingsVault.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          interestRate: new Prisma.Decimal('0.0625'),
          lastAccruedAt: expect.any(Date),
        }),
      }),
    );
    expect(prisma.savingsVault.count).toHaveBeenCalledWith({
      where: { userId: 7, status: 'active' },
    });
    expect(prisma.$queryRaw).toHaveBeenCalled();
  });

  it('blocks creation when the user already has three active vaults', async () => {
    prisma.savingsVault.count.mockResolvedValue(3);

    await expect(
      service.create(
        { name: 'Fourth vault' },
        { id: 7, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toThrow(
      new BadRequestException(
        'You have reached the maximum limit of 3 active savings vaults. Close an existing zero-balance vault before creating a new one.',
      ),
    );
    expect(prisma.savingsVault.create).not.toHaveBeenCalled();
  });

  it('credits one year of interest once and records a completed ledger entry', async () => {
    const now = new Date();
    const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    const vault = {
      id: 3,
      userId: 7,
      name: 'Emergency fund',
      balance: new Prisma.Decimal(10000),
      interestRate: new Prisma.Decimal('0.0625'),
      status: 'active',
      lastAccruedAt: oneYearAgo,
      createdAt: oneYearAgo,
    };
    prisma.savingsVault.findUnique.mockResolvedValue(vault);
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.savingsVault.update.mockResolvedValue({
      ...vault,
      balance: new Prisma.Decimal('10006.25'),
      lastAccruedAt: now,
    });
    prisma.transaction.create.mockResolvedValue({
      id: 41,
      type: 'vault_interest',
      amount: new Prisma.Decimal('6.25'),
      referenceNo: 'INT-test',
      vaultId: 3,
    });

    await expect(
      service.accrueInterest(
        3,
        'vault-interest-key',
        { id: 7, email: 'member@example.com', role: 'member' },
      ),
    ).resolves.toMatchObject({
      transactionId: 41,
      interestEarned: '6.25',
      daysAccrued: 365,
    });

    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.savingsVault.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: {
        balance: { increment: new Prisma.Decimal('6.25') },
        lastAccruedAt: expect.any(Date),
      },
    });
    expect(prisma.transaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'vault_interest',
          amount: new Prisma.Decimal('6.25'),
          status: 'success',
          vaultId: 3,
        }),
      }),
    );
  });

  it('credits at least one cent when a positive interest amount rounds below one cent', async () => {
    const now = new Date();
    const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    const vault = {
      id: 3,
      userId: 7,
      name: 'Small balance',
      balance: new Prisma.Decimal(1),
      interestRate: new Prisma.Decimal('0.0625'),
      status: 'active',
      lastAccruedAt: oneYearAgo,
      createdAt: oneYearAgo,
    };
    prisma.savingsVault.findUnique.mockResolvedValue(vault);
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.savingsVault.update.mockResolvedValue({
      ...vault,
      balance: new Prisma.Decimal('1.01'),
    });
    prisma.transaction.create.mockResolvedValue({
      id: 42,
      type: 'vault_interest',
      amount: new Prisma.Decimal('0.01'),
      vaultId: 3,
    });

    await expect(
      service.accrueInterest(
        3,
        'vault-min-interest',
        { id: 7, email: 'member@example.com', role: 'member' },
      ),
    ).resolves.toMatchObject({ interestEarned: '0.01' });
  });
});
