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
});
