import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { ContributionduesController } from './contributiondues.controller';
import { ContributionduesService } from './contributiondues.service';

describe('ContributionduesController', () => {
  let controller: ContributionduesController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ContributionduesController],
      providers: [
        ContributionduesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    controller = module.get<ContributionduesController>(ContributionduesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
