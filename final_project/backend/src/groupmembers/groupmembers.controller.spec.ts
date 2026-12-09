import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { GroupmembersController } from './groupmembers.controller';
import { GroupmembersService } from './groupmembers.service';

describe('GroupmembersController', () => {
  let controller: GroupmembersController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GroupmembersController],
      providers: [
        GroupmembersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    controller = module.get<GroupmembersController>(GroupmembersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
