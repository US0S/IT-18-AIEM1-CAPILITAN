import { Test, TestingModule } from '@nestjs/testing';
import { GroupwalletsService } from './groupwallets.service';

describe('GroupwalletsService', () => {
  let service: GroupwalletsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GroupwalletsService],
    }).compile();

    service = module.get<GroupwalletsService>(GroupwalletsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
