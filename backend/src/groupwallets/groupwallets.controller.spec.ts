import { Test, TestingModule } from '@nestjs/testing';
import { GroupwalletsController } from './groupwallets.controller';
import { GroupwalletsService } from './groupwallets.service';

describe('GroupwalletsController', () => {
  let controller: GroupwalletsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GroupwalletsController],
      providers: [GroupwalletsService],
    }).compile();

    controller = module.get<GroupwalletsController>(GroupwalletsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
