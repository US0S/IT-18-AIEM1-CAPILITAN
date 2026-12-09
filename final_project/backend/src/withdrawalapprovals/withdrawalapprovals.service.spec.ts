import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { XenditService } from '../xendit/xendit.service';
import {
  createMockPrismaService,
  createMockXenditService,
} from '../common/testing/test-mocks';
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
        { provide: XenditService, useValue: createMockXenditService() },
      ],
    }).compile();

    service = module.get<WithdrawalapprovalsService>(WithdrawalapprovalsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists approvals ordered by decision time', async () => {
    prisma.withdrawalApproval.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.withdrawalApproval.findMany).toHaveBeenCalledWith({
      orderBy: { decidedAt: 'desc' },
    });
  });
});
