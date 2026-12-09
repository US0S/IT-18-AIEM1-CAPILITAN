import { Test, TestingModule } from '@nestjs/testing';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';

describe('WithdrawalapprovalsService', () => {
  let service: WithdrawalapprovalsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [WithdrawalapprovalsService],
    }).compile();

    service = module.get<WithdrawalapprovalsService>(WithdrawalapprovalsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
