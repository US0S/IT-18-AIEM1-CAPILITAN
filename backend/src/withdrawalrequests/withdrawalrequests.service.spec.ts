import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { WithdrawalrequestsService } from './withdrawalrequests.service';

describe('WithdrawalrequestsService', () => {
  let service: WithdrawalrequestsService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WithdrawalrequestsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<WithdrawalrequestsService>(WithdrawalrequestsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('returns an empty request list for an admin', async () => {
    prisma.withdrawalRequest.findMany.mockResolvedValue([]);

    await expect(
      service.findAll({
        id: 1,
        email: 'admin@example.com',
        role: 'admin',
      }),
    ).resolves.toEqual([]);
    expect(prisma.withdrawalRequest.findMany).toHaveBeenCalledWith({
      where: undefined,
      include: { approvals: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('snapshots the wallet quorum when creating a withdrawal request', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      approvalsRequired: 3,
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 2, role: 'owner' });
    prisma.withdrawalRequest.findFirst.mockResolvedValue(null);
    prisma.withdrawalRequest.create.mockResolvedValue({
      id: 9,
      payoutAccountHolderName: 'Owner',
      payoutAccountNumber: '123456789',
    });

    await service.create(
      {
        groupId: 8,
        amount: 25,
        purpose: 'Supplies',
      },
      { id: 22, email: 'owner@example.com', role: 'member' },
    );

    expect(prisma.withdrawalRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          requestedBy: 22,
          approvalsRequiredSnapshot: 3,
        }),
        include: { approvals: true },
      }),
    );
  });

  it('rejects a second withdrawal request inside the six-hour cooldown', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      approvalsRequired: 2,
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 2, role: 'owner' });
    prisma.withdrawalRequest.findFirst.mockResolvedValue({ id: 7 });

    await expect(
      service.create(
        {
          groupId: 8,
          amount: 25,
          purpose: 'Supplies',
        },
        { id: 22, email: 'owner@example.com', role: 'member' },
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(prisma.withdrawalRequest.create).not.toHaveBeenCalled();
  });

  it('blocks a member with an overdue unpaid contribution', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      approvalsRequired: 2,
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 2, role: 'owner' });
    prisma.contributionDue.findFirst.mockResolvedValue({ id: 5 });

    await expect(
      service.create(
        {
          groupId: 8,
          amount: 25,
          purpose: 'Supplies',
        },
        { id: 22, email: 'owner@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.withdrawalRequest.create).not.toHaveBeenCalled();
  });
});
