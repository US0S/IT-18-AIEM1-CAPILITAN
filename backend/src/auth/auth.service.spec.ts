import { Test, TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { PrismaService } from '../prisma/prisma.service';
import {
  createMockConfigService,
  createMockPrismaService,
} from '../common/testing/test-mocks';
import { ConfigService } from '@nestjs/config';
import { hashPassword } from './password';
import { AuthService } from './auth.service';

const TEST_SIGNING_SECRET =
  'jest-only-signing-secret-that-must-never-be-used-in-production';

jest.setTimeout(15000);

describe('AuthService', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof createMockPrismaService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: createMockConfigService({
            AUTH_JWT_SECRET: TEST_SIGNING_SECRET,
            AUTH_ACCESS_TOKEN_TTL_SECONDS: '900',
          }),
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('creates a personal account in the registration transaction', async () => {
    prisma.user.create.mockResolvedValue({
      id: 7,
      fullName: 'Ada Lovelace',
      firstName: 'Ada',
      lastName: 'Lovelace',
      nickname: 'Ada',
      email: 'ada@example.com',
      role: 'member',
    });

    await service.register({
      firstName: 'Ada',
      lastName: 'Lovelace',
      nickname: 'Ada',
      email: ' ADA@example.com ',
      password: 'Test-only-password-123!',
    });

    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          firstName: 'Ada',
          lastName: 'Lovelace',
          nickname: 'Ada',
          email: 'ada@example.com',
        }),
      }),
    );
    expect(prisma.account.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 7,
          status: 'active',
          accountNumber: expect.stringMatching(/^NB-/),
        }),
      }),
    );
  });

  it('issues an access token after successful login without external services', async () => {
    const password = 'Test-only-password-123!';
    prisma.user.findUnique.mockResolvedValue({
      id: 7,
      email: 'member@example.com',
      role: 'member',
      isActive: true,
      passwordHash: await hashPassword(password),
    });
    const result = await service.login({
      email: ' MEMBER@example.com ',
      password,
    });

    expect(result.tokenType).toBe('Bearer');
    expect(result.accessToken.split('.')).toHaveLength(3);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'member@example.com' },
    });
  });

  it('revokes an access token on logout', async () => {
    const password = 'Test-only-password-123!';
    prisma.user.findUnique.mockResolvedValue({
      id: 7,
      email: 'member@example.com',
      role: 'member',
      isActive: true,
      passwordHash: await hashPassword(password),
    });
    const { accessToken } = await service.login({
      email: 'member@example.com',
      password,
    });

    await expect(service.logout(7, `Bearer ${accessToken}`)).resolves.toEqual({
      message: 'Logged out successfully',
      userId: 7,
    });
    expect(prisma.revokedToken.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: 7 }) }),
    );
    prisma.revokedToken.findUnique.mockResolvedValue({ id: 1 });
    await expect(service.authenticate(`Bearer ${accessToken}`)).rejects.toThrow(
      'Access token has been revoked',
    );
  });

  it('changes the password and appends an audit-chain record', async () => {
    const currentPassword = 'Current-Test-Password-123!';
    prisma.user.findUnique.mockResolvedValue({
      passwordHash: await hashPassword(currentPassword),
    });

    await service.changePassword(7, {
      currentPassword,
      newPassword: 'New-Test-Password-456!',
    });

    const updateCall = prisma.user.update.mock.calls[0][0] as {
      data: { passwordHash: string };
    };
    expect(updateCall.data.passwordHash).not.toBe('New-Test-Password-456!');
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'auth.password_changed',
          entityId: 7,
        }),
      }),
    );
  });

  it('issues distinct tokens for repeated logins within the same second', async () => {
    const password = 'Test-only-password-123!';
    prisma.user.findUnique.mockResolvedValue({
      id: 7,
      email: 'member@example.com',
      role: 'member',
      isActive: true,
      passwordHash: await hashPassword(password),
    });

    const first = await service.login({
      email: 'member@example.com',
      password,
    });
    const second = await service.login({
      email: 'member@example.com',
      password,
    });

    expect(first.accessToken).not.toEqual(second.accessToken);
  });
});
