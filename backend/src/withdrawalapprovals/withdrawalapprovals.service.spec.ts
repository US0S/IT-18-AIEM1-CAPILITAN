import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';

describe('WithdrawalapprovalsService', () => {
  let service: WithdrawalapprovalsService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WithdrawalapprovalsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<WithdrawalapprovalsService>(
      WithdrawalapprovalsService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists approvals ordered by decision time', async () => {
    prisma.withdrawalApproval.findMany.mockResolvedValue([]);

    await expect(
      service.findAll({ id: 1, email: 'admin@example.com', role: 'admin' }),
    ).resolves.toEqual([]);
    expect(prisma.withdrawalApproval.findMany).toHaveBeenCalledWith({
      where: undefined,
      orderBy: { decidedAt: 'desc' },
    });
  });

  it('prevents a withdrawal requester from approving their own request', async () => {
    prisma.withdrawalRequest.findUnique.mockResolvedValue({
      id: 4,
      requestedBy: 7,
      status: 'pending',
      group: { members: [{ userId: 7, role: 'owner' }] },
      approvals: [],
    });

    await expect(
      service.create(
        {
          requestId: 4,
          approverId: 7,
          decision: 'approved',
        },
        { id: 7, email: 'owner@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('credits the requester personal account and debits the wallet on final approval', async () => {
    const request = {
      id: 4,
      groupId: 9,
      requestedBy: 7,
      amount: new Prisma.Decimal(50),
      status: 'pending',
      approvalsRequiredSnapshot: 3,
      group: {
        members: [
          { userId: 7, role: 'owner' },
          { userId: 8, role: 'member' },
        ],
      },
    };
    prisma.withdrawalRequest.findUnique.mockResolvedValue(request);
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue(request);
    prisma.withdrawalApproval.create.mockResolvedValue({
      id: 3,
      requestId: 4,
      approverId: 8,
      decision: 'approved',
    });
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'approved' },
    ]);
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'approved' },
    ]);
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'approved' },
    ]);
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'approved' },
    ]);
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.groupMember.count.mockResolvedValue(2);
    prisma.withdrawalApproval.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    prisma.account.findFirst.mockResolvedValue({
      id: 5,
      userId: 7,
      status: 'active',
    });
    prisma.groupWallet.findUnique
      .mockResolvedValueOnce({ approvalsRequired: 3 })
      .mockResolvedValueOnce({
        id: 9,
        balance: new Prisma.Decimal(100),
      });
    prisma.transaction.create.mockResolvedValue({
      id: 12,
      amount: new Prisma.Decimal(50),
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 13 });

    await service.create(
      { requestId: 4, approverId: 8, decision: 'approved' },
      { id: 8, email: 'owner@example.com', role: 'member' },
    );

    expect(prisma.account.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { balance: { increment: request.amount } },
    });
    expect(prisma.groupWallet.update).toHaveBeenCalledWith({
      where: { id: 9 },
      data: { balance: { decrement: request.amount } },
    });
    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'group_withdrawal_credit',
        accountId: 5,
        paymentStatus: PaymentStatus.COMPLETED,
        status: 'success',
        referenceNo: expect.stringMatching(/^GW-/),
        idempotencyKey: 'group-withdrawal-4',
      }),
    });
    expect(prisma.withdrawalRequest.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { status: 'approved' },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'APPROVE_AND_SETTLE_WITHDRAWAL',
          entityId: 4,
        }),
      }),
    );
  });

  it('rejects a request when remaining eligible members cannot reach quorum', async () => {
    const request = {
      id: 4,
      groupId: 9,
      requestedBy: 7,
      amount: new Prisma.Decimal(50),
      status: 'pending',
      group: {
        members: [{ userId: 7 }, { userId: 8 }],
      },
    };
    prisma.withdrawalRequest.findUnique.mockResolvedValue(request);
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue(request);
    prisma.withdrawalApproval.create.mockResolvedValue({
      id: 3,
      requestId: 4,
      approverId: 8,
      decision: 'rejected',
    });
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'rejected' },
    ]);
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.groupWallet.findUnique.mockResolvedValue({
      approvalsRequired: 3,
    });
    prisma.groupMember.count.mockResolvedValue(2);
    prisma.withdrawalApproval.count
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1);

    await service.create(
      { requestId: 4, approverId: 8, decision: 'rejected' },
      { id: 8, email: 'member@example.com', role: 'member' },
    );

    expect(prisma.withdrawalRequest.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { status: 'rejected' },
    });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('does not alter balances when the group wallet cannot cover the payout', async () => {
    const request = {
      id: 4,
      groupId: 9,
      requestedBy: 7,
      amount: new Prisma.Decimal(50),
      status: 'pending',
      group: {
        members: [{ userId: 7 }, { userId: 8 }],
      },
    };
    prisma.withdrawalRequest.findUnique.mockResolvedValue(request);
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue(request);
    prisma.withdrawalApproval.create.mockResolvedValue({
      id: 3,
      requestId: 4,
      approverId: 8,
      decision: 'approved',
    });
    prisma.withdrawalApproval.findMany.mockResolvedValue([
      { approverId: 8, decision: 'approved' },
    ]);
    prisma.groupMember.findMany.mockResolvedValue([
      { userId: 7, role: 'owner' },
      { userId: 8, role: 'member' },
    ]);
    prisma.groupMember.count.mockResolvedValue(2);
    prisma.withdrawalApproval.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 9,
      approvalsRequired: 3,
      balance: new Prisma.Decimal(40),
    });
    prisma.account.findFirst.mockResolvedValue({
      id: 5,
      userId: 7,
      status: 'active',
    });

    await expect(
      service.create(
        { requestId: 4, approverId: 8, decision: 'approved' },
        { id: 8, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.account.update).not.toHaveBeenCalled();
    expect(prisma.groupWallet.update).not.toHaveBeenCalled();
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('does not allow approval history to be modified or removed', () => {
    expect(() => service.update(1, {})).toThrow(
      'Withdrawal approvals are immutable',
    );
    expect(() => service.remove(1)).toThrow(
      'Withdrawal approvals are immutable',
    );
  });
});
