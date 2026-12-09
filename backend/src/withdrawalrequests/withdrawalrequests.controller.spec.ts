import { Test, TestingModule } from '@nestjs/testing';
import { WithdrawalrequestsController } from './withdrawalrequests.controller';
import { WithdrawalrequestsService } from './withdrawalrequests.service';

describe('WithdrawalrequestsController', () => {
  let controller: WithdrawalrequestsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [WithdrawalrequestsController],
      providers: [WithdrawalrequestsService],
    }).compile();

    controller = module.get<WithdrawalrequestsController>(WithdrawalrequestsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
