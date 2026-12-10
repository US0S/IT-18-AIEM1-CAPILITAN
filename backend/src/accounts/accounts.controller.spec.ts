import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import {
  createMockPrismaService,
  createMockXenditService,
} from '../common/testing/test-mocks';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { XenditService } from '../xendit/xendit.service';

describe('AccountsController', () => {
  let controller: AccountsController;

  beforeEach(async () => {
    const prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AccountsController],
      providers: [
        AccountsService,
        { provide: PrismaService, useValue: prisma },
        { provide: XenditService, useValue: createMockXenditService() },
      ],
    }).compile();

    controller = module.get<AccountsController>(AccountsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
