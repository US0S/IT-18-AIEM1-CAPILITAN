import { Test, TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { PrismaService } from '../prisma/prisma.service';
import {
  createMockConfigService,
  createMockPrismaService,
} from '../common/testing/test-mocks';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';
import { hashPassword } from './password';
import { AuthService } from './auth.service';

const TEST_SIGNING_SECRET =
  'jest-only-signing-secret-that-must-never-be-used-in-production';

jest.setTimeout(15000);

function expectTokenResponse(
  result: Awaited<ReturnType<AuthService['login']>>,
) {
  if ('requiresReactivation' in result) {
    throw new Error('Expected login to return an access token');
  }
  return result;
}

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

  it('requests a demo login OTP after password verification', async () => {
    const password = 'Test-only-password-123!';
    prisma.user.findUnique.mockResolvedValue({
      id: 7,
      email: 'member@example.com',
      passwordHash: await hashPassword(password),
      isActive: true,
    });

    const result = await service.requestLoginOtp({
      email: 'member@example.com',
      password,
    });

    expect(result.sent).toBe(true);
    expect(result.message).toBe('A 6-digit verification code has been sent.');
    expect(result.devOtp).toMatch(/^\d{6}$/);
    expect(prisma.emailVerification.create).toHaveBeenCalled();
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
    const result = expectTokenResponse(
      await service.login({
        email: ' MEMBER@example.com ',
        password,
      }),
    );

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
    const { accessToken } = expectTokenResponse(
      await service.login({
        email: 'member@example.com',
        password,
      }),
    );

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

    const first = expectTokenResponse(
      await service.login({
        email: 'member@example.com',
        password,
      }),
    );
    const second = expectTokenResponse(
      await service.login({
        email: 'member@example.com',
        password,
      }),
    );

    expect(first.accessToken).not.toEqual(second.accessToken);
  });

  it('returns a reactivation prompt for a correctly authenticated self-deactivated member', async () => {
    const password = 'Test-only-password-123!';
    prisma.user.findUnique.mockResolvedValue({
      id: 11,
      email: 'member@example.com',
      role: 'member',
      isActive: false,
      passwordHash: await hashPassword(password),
    });
    prisma.auditLog.findFirst.mockResolvedValue({
      action: 'SELF_DEACTIVATE_ACCOUNT',
    });

    await expect(
      service.login({ email: 'member@example.com', password }),
    ).resolves.toMatchObject({
      requiresReactivation: true,
      email: 'member@example.com',
    });
    expect(prisma.revokedToken.create).not.toHaveBeenCalled();
  });

  it('does not allow a member to self-reactivate after admin deactivation', async () => {
    const password = 'Test-only-password-123!';
    prisma.user.findUnique.mockResolvedValue({
      id: 12,
      email: 'suspended@example.com',
      role: 'member',
      isActive: false,
      passwordHash: await hashPassword(password),
    });
    prisma.auditLog.findFirst.mockResolvedValue({
      action: 'ADMIN_DEACTIVATE_USER',
    });

    await expect(
      service.login({ email: 'suspended@example.com', password }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reactivates a self-deactivated account with a new session and audit record', async () => {
    const password = 'Test-only-password-123!';
    const user = {
      id: 13,
      email: 'reactivate@example.com',
      role: 'member',
      isActive: false,
      passwordHash: await hashPassword(password),
      fullName: 'Test Member',
      firstName: 'Test',
      lastName: 'Member',
      nickname: 'Tester',
    };
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.user.update.mockResolvedValue({ ...user, isActive: true });
    prisma.auditLog.findFirst
      .mockResolvedValueOnce({ action: 'SELF_DEACTIVATE_ACCOUNT' })
      .mockResolvedValueOnce(null);

    const result = await service.reactivateSelf({
      email: user.email,
      password,
    });

    expect(result.accessToken.split('.')).toHaveLength(3);
    expect(result.user).toMatchObject({ id: 13, role: 'member' });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: true } }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SELF_REACTIVATE_ACCOUNT',
          entityId: 13,
        }),
      }),
    );
  });

  it('self-deactivation revokes the active token and appends an audit record', async () => {
    const password = 'Test-only-password-123!';
    const user = {
      id: 14,
      email: 'deactivate@example.com',
      role: 'member',
      isActive: true,
      passwordHash: await hashPassword(password),
      fullName: 'Test Member',
      firstName: 'Test',
      lastName: 'Member',
      nickname: 'Tester',
    };
    prisma.user.findUnique.mockResolvedValue(user);
    const { accessToken } = expectTokenResponse(
      await service.login({
        email: user.email,
        password,
      }),
    );

    await expect(
      service.deactivateSelf(14, password, `Bearer ${accessToken}`),
    ).resolves.toMatchObject({ message: 'Your account has been deactivated' });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } }),
    );
    expect(prisma.revokedToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 14,
          jti: expect.any(String),
        }),
      }),
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SELF_DEACTIVATE_ACCOUNT',
          entityId: 14,
        }),
      }),
    );
  });
});
