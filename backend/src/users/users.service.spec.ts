import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { UsersService } from './users.service';
import { hashPassword } from '../auth/password';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('rejects email change requests with an incorrect password', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 8,
      email: 'member@example.com',
      passwordHash: await hashPassword('Correct!Password8'),
      isActive: true,
    });

    await expect(
      service.requestEmailChange(
        { id: 8, email: 'member@example.com', role: 'member' },
        'WrongPassword!',
        'new@example.com',
      ),
    ).rejects.toThrow('Incorrect account password.');
  });

  it('lists users using the safe projection', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      select: {
        id: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { id: 'desc' },
    });
  });

  it('searches, filters, and paginates users with a safe projection', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 22, email: 'ada@example.com' }]);
    prisma.user.count.mockResolvedValue(16);

    await expect(
      service.findAll({
        page: '2',
        search: 'Ada',
        role: 'ADMIN',
        status: 'active',
      }),
    ).resolves.toEqual({
      items: [{ id: 22, email: 'ada@example.com' }],
      total: 16,
      page: 2,
      limit: 15,
      totalPages: 2,
    });

    const query = prisma.user.findMany.mock.calls[0]?.[0] as {
      where: { AND: Array<Record<string, unknown>> };
      skip: number;
      take: number;
      select: Record<string, unknown>;
    };
    expect(query.skip).toBe(15);
    expect(query.take).toBe(15);
    expect(query.where.AND).toEqual(
      expect.arrayContaining([
        { role: { equals: 'admin', mode: 'insensitive' } },
        { isActive: true },
        {
          OR: expect.arrayContaining([
            { email: { contains: 'Ada', mode: 'insensitive' } },
          ]),
        },
      ]),
    );
    expect(query.select).not.toHaveProperty('passwordHash');
  });

  it('creates an administrator atomically with a hashed password, account, and audit event', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 27,
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      nickname: 'Ada',
      email: 'ada.admin@example.com',
      role: 'admin',
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);

    const result = await service.createByAdmin(4, {
      firstName: ' Ada ',
      lastName: ' Lovelace ',
      nickname: ' Ada ',
      email: ' ADA.ADMIN@example.com ',
      password: 'TestPass123!',
    });

    expect(result).not.toHaveProperty('passwordHash');
    expect(result).toMatchObject({
      id: 27,
      email: 'ada.admin@example.com',
      role: 'admin',
      isActive: true,
    });
    const createCall = prisma.user.create.mock.calls[0]?.[0] as {
      data: Record<string, unknown>;
      select: Record<string, unknown>;
    };
    expect(createCall.data).toMatchObject({
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      nickname: 'Ada',
      email: 'ada.admin@example.com',
      role: 'admin',
      isActive: true,
    });
    expect(createCall.data.passwordHash).toEqual(expect.stringMatching(/^\$2[aby]\$12\$/));
    expect(createCall.select).not.toHaveProperty('passwordHash');
    expect(prisma.account.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 27,
          accountNumber: expect.stringMatching(/^NB-/),
          status: 'active',
        }),
      }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 4,
          action: 'CREATE_ADMIN_USER',
          entityType: 'User',
          entityId: 27,
        }),
      }),
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('defaults admin-created accounts to the admin role and first-name nickname', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 28,
      fullName: 'Grace Hopper',
      firstName: 'Grace',
      lastName: 'Hopper',
      nickname: 'Grace',
      email: 'grace@example.com',
      role: 'admin',
      isActive: true,
    });
    prisma.auditLog.findFirst.mockResolvedValue(null);

    await service.createByAdmin(4, {
      firstName: 'Grace',
      lastName: 'Hopper',
      email: 'grace@example.com',
      password: 'TestPass123!',
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          role: 'admin',
          nickname: 'Grace',
        }),
      }),
    );
  });

  it('rejects duplicate admin emails with a conflict response', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 9 });

    await expect(
      service.createByAdmin(4, {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: ' ADA@example.com ',
        password: 'TestPass123!',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('prevents an administrator from deactivating an administrator account', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 8,
      role: 'admin',
      isActive: true,
    });

    await expect(
      service.setStatus(8, false, {
        id: 7,
        email: 'admin@example.com',
        role: 'admin',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('records an admin deactivation in the audit chain', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 8,
      role: 'member',
      isActive: true,
    });
    prisma.user.update.mockResolvedValue({ id: 8, isActive: false });
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 21 });

    await expect(
      service.setStatus(8, false, {
        id: 7,
        email: 'admin@example.com',
        role: 'admin',
      }),
    ).resolves.toEqual({ id: 8, isActive: false });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'ADMIN_DEACTIVATE_USER',
          entityType: 'User',
          entityId: 8,
          userId: 7,
        }),
      }),
    );
  });

  it('allows administrators to inspect profile metadata and memberships', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 8,
      fullName: 'A Member',
      role: 'member',
      memberships: [{ groupId: 3 }],
    });

    await expect(
      service.getProfile(8, {
        id: 7,
        email: 'admin@example.com',
        role: 'admin',
      }),
    ).resolves.toMatchObject({ id: 8, role: 'member' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          memberships: expect.any(Object),
          isActive: true,
          createdAt: true,
        }),
      }),
    );
    const selected = prisma.user.findUnique.mock.calls[0]?.[0] as {
      select: Record<string, unknown>;
    };
    expect(selected.select).not.toHaveProperty('passwordHash');
  });
});
