import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { ContributionduesService } from './contributiondues.service';

describe('ContributionduesService', () => {
  let service: ContributionduesService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContributionduesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ContributionduesService>(ContributionduesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists contribution dues in due-date order', async () => {
    prisma.contributionDue.findMany.mockResolvedValue([]);

    await expect(service.findAll()).resolves.toEqual([]);
    expect(prisma.contributionDue.findMany).toHaveBeenCalledWith({
      orderBy: { dueDate: 'asc' },
    });
  });
});
