import { ForbiddenException, HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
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
      include: {
        approvals: true,
        group: {
          select: {
            approvalsRequired: true,
            members: { select: { userId: true, role: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('returns the effective quorum and counts only active eligible approvals', async () => {
    prisma.withdrawalRequest.findMany.mockResolvedValue([
      {
        id: 9,
        groupId: 8,
        requestedBy: 7,
        amount: 25,
        status: 'approved',
        approvalsRequiredSnapshot: 3,
        payoutAccountHolderName: 'Owner',
        payoutAccountNumber: '123456789',
        group: {
          approvalsRequired: 3,
          members: [{ userId: 7 }, { userId: 8 }],
        },
        approvals: [
          { approverId: 8, decision: 'approved' },
          { approverId: 9, decision: 'approved' },
          { approverId: 7, decision: 'approved' },
        ],
      },
    ]);

    await expect(
      service.findAll({ id: 1, email: 'admin@example.com', role: 'admin' }),
    ).resolves.toMatchObject([
      { approvalsRequiredSnapshot: 1, effectiveApprovalCount: 1 },
    ]);
  });

  it('caps the withdrawal quorum to the eligible members when creating a request', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      approvalsRequired: 3,
      status: 'active',
    });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 2, role: 'owner' });
    prisma.groupMember.count.mockResolvedValue(2);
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
          approvalsRequiredSnapshot: 1,
        }),
        include: { approvals: true },
      }),
    );
  });

  it('rejects a second withdrawal request inside the six-hour cooldown', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      approvalsRequired: 2,
      status: 'active',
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
      status: 'active',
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

  it('immediately settles a solo-member withdrawal without requiring votes', async () => {
    const request = {
      id: 9,
      groupId: 8,
      requestedBy: 22,
      amount: new Prisma.Decimal(25),
      approvalsRequiredSnapshot: 1,
      status: 'pending',
    };
    prisma.groupWallet.findUnique
      .mockResolvedValueOnce({
        id: 8,
        approvalsRequired: 3,
        status: 'active',
      })
      .mockResolvedValueOnce({ approvalsRequired: 3 })
      .mockResolvedValueOnce({
        id: 8,
        balance: new Prisma.Decimal(100),
      });
    prisma.groupMember.findUnique.mockResolvedValue({ id: 2, role: 'owner' });
    prisma.groupMember.count.mockResolvedValue(1);
    prisma.withdrawalRequest.findFirst.mockResolvedValue(null);
    prisma.withdrawalRequest.create.mockResolvedValue({
      ...request,
      approvals: [],
    });
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue(request);
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 9,
      groupId: 8,
      requestedBy: 22,
      amount: new Prisma.Decimal(25),
      status: 'pending',
      requiredAdminApprovalsSnapshot: 0,
      requiredMemberApprovalsSnapshot: 0,
    });
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 22, role: 'owner' },
    ]);
    prisma.withdrawalApproval.findMany.mockResolvedValue([]);
    prisma.account.findFirst.mockResolvedValue({
      id: 5,
      userId: 22,
      status: 'active',
    });
    prisma.withdrawalApproval.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    prisma.transaction.create.mockResolvedValue({
      id: 12,
      amount: new Prisma.Decimal(25),
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 13 });

    await service.create(
      { groupId: 8, amount: 25, purpose: 'Supplies' },
      { id: 22, email: 'owner@example.com', role: 'member' },
    );

    expect(prisma.withdrawalRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          approvalsRequiredSnapshot: 1,
          status: 'pending',
        }),
      }),
    );
    expect(prisma.withdrawalRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'pending' }),
      }),
    );
    expect(prisma.account.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { balance: { increment: expect.anything() } },
    });
    expect(prisma.withdrawalApproval.create).not.toHaveBeenCalled();
    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentStatus: PaymentStatus.COMPLETED,
      }),
    });
  });

  it('reconciles an already-quorate pending request while listing requests', async () => {
    const request = {
      id: 9,
      groupId: 8,
      requestedBy: 7,
      amount: new Prisma.Decimal(25),
      purpose: 'Supplies',
      status: 'pending',
      approvalsRequiredSnapshot: 3,
      payoutAccountHolderName: null,
      payoutAccountNumber: null,
      group: {
        approvalsRequired: 3,
        members: [{ userId: 7 }, { userId: 8 }],
      },
      approvals: [{ approverId: 8, decision: 'approved' }],
    };
    prisma.withdrawalRequest.findMany
      .mockResolvedValueOnce([request])
      .mockResolvedValueOnce([{ ...request, status: 'approved' }]);
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue(request);
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 9,
      groupId: 8,
      requestedBy: 7,
      amount: new Prisma.Decimal(25),
      status: 'pending',
      requiredAdminApprovalsSnapshot: 0,
      requiredMemberApprovalsSnapshot: 0,
    });
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'approved' },
    ]);
    prisma.groupWallet.findUnique
      .mockResolvedValueOnce({ approvalsRequired: 3 })
      .mockResolvedValueOnce({ id: 8, balance: new Prisma.Decimal(100) });
    prisma.groupMember.count.mockResolvedValue(2);
    prisma.withdrawalApproval.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    prisma.account.findFirst.mockResolvedValue({
      id: 5,
      userId: 7,
      status: 'active',
    });
    prisma.transaction.create.mockResolvedValue({
      id: 12,
      amount: new Prisma.Decimal(25),
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 13 });

    await expect(
      service.findAll({ id: 1, email: 'admin@example.com', role: 'admin' }),
    ).resolves.toMatchObject([
      {
        id: 9,
        status: 'approved',
        approvalsRequiredSnapshot: 1,
        effectiveApprovalCount: 1,
      },
    ]);
    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'group_withdrawal_credit',
        groupId: 8,
        withdrawalRequestId: 9,
      }),
    });
  });
});
