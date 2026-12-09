import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { WithdrawalrequestsController } from './withdrawalrequests.controller';
import { WithdrawalrequestsService } from './withdrawalrequests.service';

describe('WithdrawalrequestsController', () => {
  let controller: WithdrawalrequestsController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WithdrawalrequestsController],
      providers: [
        WithdrawalrequestsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    controller = module.get<WithdrawalrequestsController>(WithdrawalrequestsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
