import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { AuditlogsController } from './auditlogs.controller';
import { AuditlogsService } from './auditlogs.service';

describe('AuditlogsController', () => {
  let controller: AuditlogsController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuditlogsController],
      providers: [
        AuditlogsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    controller = module.get<AuditlogsController>(AuditlogsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
