import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { AuditlogsService } from './auditlogs.service';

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
      orderBy: { createdAt: 'desc' },
    });
  });
});
