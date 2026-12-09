import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { GroupwalletsController } from './groupwallets.controller';
import { GroupwalletsService } from './groupwallets.service';

describe('GroupwalletsController', () => {
  let controller: GroupwalletsController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GroupwalletsController],
      providers: [
        GroupwalletsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    controller = module.get<GroupwalletsController>(GroupwalletsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
