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
          { account: { userId: 21 } },
          { group: { members: { some: { userId: 21 } } } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  });
});
