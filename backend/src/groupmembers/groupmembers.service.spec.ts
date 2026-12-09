import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { GroupmembersService } from './groupmembers.service';

describe('GroupmembersService', () => {
  let service: GroupmembersService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupmembersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<GroupmembersService>(GroupmembersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists group members with related users and wallets', async () => {
    prisma.groupMember.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.groupMember.findMany).toHaveBeenCalledWith({
      include: { user: true, group: true },
      orderBy: { id: 'asc' },
    });
  });
});
