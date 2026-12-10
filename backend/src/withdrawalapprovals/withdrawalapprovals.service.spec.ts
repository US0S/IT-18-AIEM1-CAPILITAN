import { ForbiddenException } from '@nestjs/common';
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
      approvalsRequiredSnapshot: 1,
      group: { members: [{ userId: 8, role: 'owner' }] },
      approvals: [],
    };
    prisma.withdrawalRequest.findUnique.mockResolvedValue(request);
    prisma.withdrawalRequest.findUniqueOrThrow.mockResolvedValue(request);
    prisma.withdrawalApproval.create.mockResolvedValue({
      id: 3,
      requestId: 4,
      approverId: 8,
      decision: 'approved',
    });
    prisma.account.findFirst.mockResolvedValue({
      id: 5,
      userId: 7,
      status: 'active',
    });
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 9,
      balance: new Prisma.Decimal(100),
    });
    prisma.transaction.create.mockResolvedValue({
      id: 12,
      amount: new Prisma.Decimal(50),
      referenceNo: 'GWC-test',
    });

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
      }),
    });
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
