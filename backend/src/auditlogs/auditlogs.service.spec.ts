import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { AuditlogsService } from './auditlogs.service';
import { auditEntryHash } from './audit-chain';

describe('AuditlogsService', () => {
  let service: AuditlogsService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditlogsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AuditlogsService>(AuditlogsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists audit events newest first', async () => {
    prisma.auditLog.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      select: {
        id: true,
        userId: true,
        action: true,
        entityType: true,
        entityId: true,
        hash: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            fullName: true,
            firstName: true,
            lastName: true,
            nickname: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('acquires the audit-chain lock without deserializing its void result', async () => {
    await service.create(
      {
        userId: 3,
        action: 'test.action',
        entityType: 'Test',
        entityId: 1,
      },
      { id: 3, email: 'member@example.com', role: 'MEMBER' },
    );

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('verifies a valid hash chain', async () => {
    const entry = {
      userId: 3,
      action: 'cash_in.completed',
      entityType: 'Transaction',
      entityId: 12,
      details: { amount: '20.00' },
    };
    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: 1,
        ...entry,
        previousHash: null,
        hash: auditEntryHash(entry, null),
      },
    ]);

    await expect(service.verify()).resolves.toEqual({
      valid: true,
      checked: 1,
      brokenAtId: null,
    });
  });

  it('identifies a tampered audit entry', async () => {
    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: 5,
        userId: 3,
        action: 'cash_in.completed',
        entityType: 'Transaction',
        entityId: 12,
        details: { amount: '20.00' },
        previousHash: null,
        hash: 'tampered',
      },
    ]);

    await expect(service.verify()).resolves.toEqual({
      valid: false,
      checked: 1,
      brokenAtId: 5,
    });
  });

  it('does not allow audit entries to be changed or deleted', () => {
    expect(() => service.update(1, {})).toThrow(
      'Audit log entries are immutable',
    );
    expect(() => service.remove(1)).toThrow('Audit log entries are immutable');
  });
});
