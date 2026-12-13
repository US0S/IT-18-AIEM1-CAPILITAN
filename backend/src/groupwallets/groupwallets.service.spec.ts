import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { GroupwalletsService } from './groupwallets.service';
import { Prisma } from '../generated/prisma/client';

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

  it('rejects deletion of a wallet that is not archived', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      ownerId: 7,
      balance: new Prisma.Decimal(0),
      status: 'active',
    });

    await expect(
      service.remove(8, {
        id: 7,
        email: 'owner@example.com',
        role: 'member',
      }),
    ).rejects.toThrow('Only archived group wallets can be deleted');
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

  it('searches and paginates administrator wallet results', async () => {
    prisma.groupWallet.findMany.mockResolvedValue([
      {
        id: 8,
        name: 'Student Council',
        inviteCode: 'COUNCIL',
        approvalsRequired: 3,
        members: [{ userId: 7 }],
        owner: {
          fullName: 'Group Owner',
          firstName: 'Group',
          lastName: 'Owner',
          nickname: null,
        },
        _count: { members: 1 },
      },
    ]);
    prisma.groupWallet.count.mockResolvedValue(16);

    await expect(
      service.findAll(
        { id: 1, email: 'admin@example.com', role: 'admin' },
        { page: '2', search: 'Council', status: 'ACTIVE' },
      ),
    ).resolves.toMatchObject({
      total: 16,
      page: 2,
      limit: 15,
      totalPages: 2,
      items: [{ name: 'Student Council', ownerName: 'Group Owner', totalMembers: 1 }],
    });

    const query = prisma.groupWallet.findMany.mock.calls[0]?.[0] as {
      where: { AND: Array<Record<string, unknown>> };
      skip: number;
      take: number;
    };
    expect(query.skip).toBe(15);
    expect(query.take).toBe(15);
    expect(query.where.AND).toEqual(
      expect.arrayContaining([
        { status: { equals: 'ACTIVE', mode: 'insensitive' } },
        {
          OR: expect.arrayContaining([
            { name: { contains: 'Council', mode: 'insensitive' } },
          ]),
        },
      ]),
    );
    expect(prisma.groupWallet.count).toHaveBeenCalledWith({
      where: query.where,
    });
  });

  it('returns the configured quorum and caps effective approvals by eligible members', async () => {
    prisma.groupWallet.findMany.mockResolvedValue([
      {
        id: 8,
        approvalsRequired: 3,
        members: [{ userId: 7 }, { userId: 8 }],
      },
    ]);

    await expect(
      service.findAll({
        id: 7,
        email: 'owner@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject([
      { approvalsRequired: 1, configuredApprovalsRequired: 3 },
    ]);
  });

  it('uses zero approvals for solo wallets and the configured quorum when enough members exist', async () => {
    prisma.groupWallet.findMany.mockResolvedValue([
      { id: 1, approvalsRequired: 3, members: [{ userId: 7 }] },
      {
        id: 2,
        approvalsRequired: 3,
        members: [{ userId: 7 }, { userId: 8 }, { userId: 9 }, { userId: 10 }],
      },
    ]);

    await expect(
      service.findAll({
        id: 7,
        email: 'owner@example.com',
        role: 'member',
      }),
    ).resolves.toMatchObject([
      { approvalsRequired: 0, configuredApprovalsRequired: 3 },
      { approvalsRequired: 3, configuredApprovalsRequired: 3 },
    ]);
  });

  it('provides administrators with wallet roster and financial activity aggregates', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      ownerId: 7,
      name: 'Student Council',
      balance: { toFixed: () => '900.00' },
      status: 'active',
      approvalsRequired: 3,
      owner: { fullName: 'Group Owner', firstName: 'Group', lastName: 'Owner', nickname: null },
      members: [
        {
          id: 1,
          userId: 7,
          role: 'owner',
          user: {
            id: 7,
            fullName: 'Group Owner',
            firstName: 'Group',
            lastName: 'Owner',
            nickname: null,
            email: 'owner@example.com',
            role: 'member',
            isActive: true,
          },
        },
      ],
      _count: { members: 1 },
      transactions: [],
    });
    prisma.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: { toFixed: () => '1200.00' } } })
      .mockResolvedValueOnce({ _sum: { amount: { toFixed: () => '300.00' } } });

    await expect(
      service.adminOverview(8, {
        id: 1,
        email: 'admin@example.com',
        role: 'admin',
      }),
    ).resolves.toMatchObject({
      ownerName: 'Group Owner',
      totalMembers: 1,
      approvalsRequired: 0,
      configuredApprovalsRequired: 3,
      totalContributions: '1200.00',
      totalWithdrawals: '300.00',
      members: [{ user: { email: 'owner@example.com', isActive: true } }],
    });
    expect(prisma.transaction.aggregate).toHaveBeenCalledTimes(2);
  });

  it('updates group settings for the owner and appends an audit record', async () => {
    const wallet = {
      id: 8,
      ownerId: 7,
      name: 'Old name',
      approvalsRequired: 3,
      members: [{ userId: 7 }, { userId: 8 }],
    };
    const updatedWallet = {
      ...wallet,
      name: 'Updated name',
      approvalsRequired: 2,
    };
    prisma.groupWallet.findUnique
      .mockResolvedValueOnce(wallet)
      .mockResolvedValueOnce(updatedWallet)
      .mockResolvedValueOnce(updatedWallet);
    prisma.groupWallet.update.mockResolvedValue(updatedWallet);
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 10 });

    await expect(
      service.update(
        8,
        { name: ' Updated name ', approvalsRequired: 2 },
        { id: 7, email: 'owner@example.com', role: 'member' },
      ),
    ).resolves.toMatchObject({
      name: 'Updated name',
      approvalsRequired: 1,
      configuredApprovalsRequired: 2,
    });
    expect(prisma.groupWallet.update).toHaveBeenCalledWith({
      where: { id: 8 },
      data: { name: 'Updated name', approvalsRequired: 2 },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'UPDATE_GROUP_WALLET',
          entityId: 8,
          userId: 7,
        }),
      }),
    );
  });

  it('forbids a non-owner from editing the wallet', async () => {
    prisma.groupWallet.findUnique.mockResolvedValue({
      id: 8,
      ownerId: 7,
      members: [{ userId: 7 }, { userId: 8 }],
    });

    await expect(
      service.update(
        8,
        { name: 'Not allowed' },
        { id: 8, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.groupWallet.update).not.toHaveBeenCalled();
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
