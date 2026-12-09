import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { GroupwalletsService } from './groupwallets.service';

describe('GroupwalletsService', () => {
  let service: GroupwalletsService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupwalletsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<GroupwalletsService>(GroupwalletsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('limits wallet lists to member wallets', async () => {
    prisma.groupWallet.findMany.mockResolvedValue([]);

    await expect(
      service.findAll({
        id: 12,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toEqual([]);
    expect(prisma.groupWallet.findMany).toHaveBeenCalledWith({
      where: { members: { some: { userId: 12 } } },
      include: { members: true },
      orderBy: { id: 'asc' },
    });
  });
});
