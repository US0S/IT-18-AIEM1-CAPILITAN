import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { hashPassword } from './password';
import { AuthService } from './auth.service';

const TEST_SIGNING_SECRET =
  'jest-only-signing-secret-that-must-never-be-used-in-production';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof createMockPrismaService>;
  let originalSecret: string | undefined;

  beforeEach(async () => {
    originalSecret = process.env.AUTH_JWT_SECRET;
    process.env.AUTH_JWT_SECRET = TEST_SIGNING_SECRET;
    prisma = createMockPrismaService();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.AUTH_JWT_SECRET;
    } else {
      process.env.AUTH_JWT_SECRET = originalSecret;
    }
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
});
