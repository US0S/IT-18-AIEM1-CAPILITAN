import { ForbiddenException } from '@nestjs/common';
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

  it('returns only public profile fields to another member of the same wallet', async () => {
    prisma.groupMember.findUnique
      .mockResolvedValueOnce({ id: 1 })
      .mockResolvedValueOnce({ role: 'member' });
    prisma.user.findUnique.mockResolvedValue({
      firstName: 'Alex',
      lastName: 'Student',
      fullName: 'Alex Student',
      nickname: 'Lex',
      program: 'BSIT',
      yearLevel: '2nd year',
      bio: 'CSU student',
    });

    await expect(
      service.findPublicMemberProfile(4, 8, {
        id: 7,
        email: 'member@example.com',
        role: 'member',
      }),
    ).resolves.toEqual({
      nickname: 'Lex',
      fullName: 'Alex Student',
      program: 'BSIT',
      yearLevel: '2nd year',
      bio: 'CSU student',
      groupRole: 'member',
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 8 },
      select: {
        firstName: true,
        lastName: true,
        fullName: true,
        nickname: true,
        program: true,
        yearLevel: true,
        bio: true,
      },
    });
  });

  it('does not expose a public profile to a non-member', async () => {
    prisma.groupMember.findUnique.mockResolvedValue(null);

    await expect(
      service.findPublicMemberProfile(4, 8, {
        id: 7,
        email: 'outsider@example.com',
        role: 'member',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
