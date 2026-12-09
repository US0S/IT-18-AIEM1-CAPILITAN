import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import {
  createMockConfigService,
  createMockPrismaService,
} from '../common/testing/test-mocks';
import { PrismaService } from '../prisma/prisma.service';
import { XenditService } from './xendit.service';

describe('XenditService', () => {
  let service: XenditService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        XenditService,
        { provide: PrismaService, useValue: createMockPrismaService() },
        { provide: ConfigService, useValue: createMockConfigService() },
      ],
    }).compile();

    service = module.get<XenditService>(XenditService);
  });

  it('is defined with mocked dependencies', () => {
    expect(service).toBeDefined();
  });

  it('fails clearly when Xendit credentials are not configured', async () => {
    await expect(service.getBalance()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
