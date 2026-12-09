import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { XenditService } from '../xendit/xendit.service';
import {
  createMockPrismaService,
  createMockXenditService,
} from '../common/testing/test-mocks';
import { WithdrawalapprovalsController } from './withdrawalapprovals.controller';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';

describe('WithdrawalapprovalsController', () => {
  let controller: WithdrawalapprovalsController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WithdrawalapprovalsController],
      providers: [
        WithdrawalapprovalsService,
        { provide: PrismaService, useValue: prisma },
        { provide: XenditService, useValue: createMockXenditService() },
      ],
    }).compile();

    controller = module.get<WithdrawalapprovalsController>(WithdrawalapprovalsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
