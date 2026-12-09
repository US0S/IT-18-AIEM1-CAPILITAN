import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { AccountsService } from './accounts.service';

describe('AccountsService', () => {
  let service: AccountsService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AccountsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AccountsService>(AccountsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('filters account lists to the requesting user', async () => {
    prisma.account.findMany.mockResolvedValue([]);
    const requester = { id: 8, email: 'member@example.com', role: 'member' };

    await expect(service.findAll(requester)).resolves.toEqual([]);
    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: { userId: 8 },
      orderBy: { id: 'asc' },
    });
  });
});
