import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { Prisma } from '../generated/prisma/client';
import { ContributionduesService } from './contributiondues.service';

describe('ContributionduesService', () => {
  let service: ContributionduesService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContributionduesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ContributionduesService>(ContributionduesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists contribution dues in due-date order', async () => {
    prisma.contributionDue.findMany.mockResolvedValue([]);

    await expect(
      service.findAll({ id: 1, email: 'admin@example.com', role: 'admin' }),
    ).resolves.toEqual([]);
    expect(prisma.contributionDue.findMany).toHaveBeenCalledWith({
      where: undefined,
      orderBy: { dueDate: 'asc' },
    });
  });

  it('reports payment status for every member in a group', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 4,
      members: [{ userId: 7 }, { userId: 8 }],
      contributionDues: [{
        id: 12,
        title: 'Club dues',
        amount: new Prisma.Decimal(100),
        dueDate: new Date('2020-01-01T00:00:00.000Z'),
        payments: [{ userId: 7, paidAt: new Date() }],
      }],
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 1 });

    await expect(
      service.status(4, {
        id: 7,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject({
      groupId: 4,
      dues: [{
        id: 12,
        members: [
          { userId: 7, status: 'PAID' },
          { userId: 8, status: 'OVERDUE' },
        ],
      }],
    });
  });

  it('rejects contribution payments for archived group wallets', async () => {
    prisma.contributionDue.findUnique.mockResolvedValue({
      id: 12,
      groupId: 4,
      amount: new Prisma.Decimal(100),
    });
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 4,
      status: 'archived',
    });

    await expect(
      service.pay(12, { accountId: 5 }, 'payment-key', {
        id: 7,
        email: 'member@example.com',
        role: 'member',
      }),
    ).rejects.toThrow(
      'Archived group wallets cannot accept contribution payments',
    );
  });

  it('records a contribution payment and links it to the due', async () => {
    const due = {
      id: 12,
      groupId: 4,
      amount: new Prisma.Decimal(100),
    };
    const account = {
      id: 5,
      userId: 7,
      status: 'active',
      balance: new Prisma.Decimal(300),
    };
    prisma.contributionDue.findUnique.mockResolvedValue(due);
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 4,
      status: 'active',
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 1 });
    prisma.account.findUnique.mockResolvedValue(account);
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.contributionPayment.findUnique.mockResolvedValue(null);
    prisma.transaction.create.mockResolvedValue({
      id: 20,
      type: 'contribution_payment',
      amount: due.amount,
      accountId: 5,
      contributionId: 12,
    });

    await service.pay(12, { accountId: 5 }, 'payment-key', {
      id: 7,
      email: 'member@example.com',
      role: 'member',
    });

    expect(prisma.account.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { balance: { decrement: due.amount } },
    });
    expect(prisma.groupWallet.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { balance: { increment: due.amount } },
    });
    expect(prisma.contributionPayment.create).toHaveBeenCalledWith({
      data: { dueId: 12, userId: 7, transactionId: 20 },
    });
  });
});
