import { ConfigService } from '@nestjs/config';
import {
  createMockConfigService,
  createMockPrismaService,
} from '../common/testing/test-mocks';
import { PrismaService } from '../prisma/prisma.service';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { verifyPassword } from './password';

describe('AdminBootstrapService', () => {
  it('creates a missing development admin and personal account when explicitly enabled', async () => {
    const prisma = createMockPrismaService();
    const config = createMockConfigService({
      NODE_ENV: 'development',
      BOOTSTRAP_ADMIN_ON_STARTUP: 'true',
      BOOTSTRAP_ADMIN_EMAIL: 'admin@example.com',
      BOOTSTRAP_ADMIN_NAME: 'Local Administrator',
      BOOTSTRAP_ADMIN_PASSWORD: 'strong-local-password',
    });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({
      id: 8,
      email: 'admin@example.com',
      role: 'admin',
    });
    prisma.account.findFirst.mockResolvedValue(null);
    prisma.account.create.mockResolvedValue({ id: 18 });

    const service = new AdminBootstrapService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
    );
    await service.onModuleInit();

    const upsert = prisma.user.upsert.mock.calls[0]?.[0] as {
      create: {
        firstName: string;
        lastName: string;
        nickname: string;
        passwordHash: string;
        role: string;
        isActive: boolean;
      };
    };
    expect(upsert.create).toMatchObject({
      firstName: 'Local',
      lastName: 'Administrator',
      nickname: 'Local Administrator',
      role: 'admin',
      isActive: true,
    });
    await expect(
      verifyPassword('strong-local-password', upsert.create.passwordHash),
    ).resolves.toBe(true);
    expect(prisma.account.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 8,
          status: 'active',
        }),
      }),
    );
  });

  it('does not provision an admin at startup in production', async () => {
    const prisma = createMockPrismaService();
    const config = createMockConfigService({
      NODE_ENV: 'production',
      BOOTSTRAP_ADMIN_ON_STARTUP: 'true',
      BOOTSTRAP_ADMIN_EMAIL: 'admin@example.com',
      BOOTSTRAP_ADMIN_PASSWORD: 'strong-local-password',
    });
    const service = new AdminBootstrapService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
    );

    await service.onModuleInit();

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
