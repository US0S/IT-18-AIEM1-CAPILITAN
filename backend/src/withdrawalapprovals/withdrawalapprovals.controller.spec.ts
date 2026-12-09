import { Test, TestingModule } from '@nestjs/testing';
import { WithdrawalapprovalsController } from './withdrawalapprovals.controller';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';

describe('WithdrawalapprovalsController', () => {
  let controller: WithdrawalapprovalsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WithdrawalapprovalsController],
      providers: [WithdrawalapprovalsService],
    }).compile();

    controller = module.get<WithdrawalapprovalsController>(WithdrawalapprovalsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
