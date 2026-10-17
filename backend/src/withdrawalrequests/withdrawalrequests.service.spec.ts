import { Test, TestingModule } from '@nestjs/testing';
import { WithdrawalrequestsService } from './withdrawalrequests.service';

describe('WithdrawalrequestsService', () => {
  let service: WithdrawalrequestsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [WithdrawalrequestsService],
    }).compile();

    service = module.get<WithdrawalrequestsService>(WithdrawalrequestsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
