import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { hashPassword, verifyPassword } from './password';
import { AccessTokenPayload, AuthenticatedUser } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { appendAuditEntry } from '../auditlogs/audit-chain';

const DEFAULT_TOKEN_TTL_SECONDS = 900;

@Injectable()
export class AuthService {
  private readonly signingSecret: string;
  private readonly tokenTtlSeconds: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const secret =
      this.config.get<string>('AUTH_JWT_SECRET') ??
      this.config.get<string>('JWT_SECRET');
    if (!secret || Buffer.byteLength(secret) < 32) {
      throw new Error(
        'AUTH_JWT_SECRET must be configured with at least 32 bytes',
      );
    }
    this.signingSecret = secret;
    const configuredTtl = Number.parseInt(
      this.config.get<string>('AUTH_ACCESS_TOKEN_TTL_SECONDS') ??
        this.config.get<string>('JWT_EXPIRES_IN') ??
        '',
      10,
    );
    this.tokenTtlSeconds =
      Number.isInteger(configuredTtl) &&
      configuredTtl > 0 &&
      configuredTtl <= 86_400
        ? configuredTtl
        : DEFAULT_TOKEN_TTL_SECONDS;
  }

  async register(input: RegisterDto) {
    const email = input.email.trim().toLowerCase();
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    try {
      const passwordHash = await hashPassword(input.password);
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            fullName: `${firstName} ${lastName}`,
            firstName,
            lastName,
            nickname: input.nickname?.trim() || null,
            email,
            passwordHash,
          },
          select: {
            id: true,
            fullName: true,
            firstName: true,
            lastName: true,
            nickname: true,
            email: true,
            role: true,
          },
        });
        await tx.account.create({
          data: {
            userId: created.id,
            accountNumber: `NB-${randomUUID()}`,
            status: 'active',
          },
        });
        return created;
      });
      return { user };
    } catch (error) {
      if (this.prismaErrorCode(error) === 'P2002') {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  async login(input: LoginDto) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (
      !user ||
      !user.isActive ||
      !(await verifyPassword(input.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const now = Math.floor(Date.now() / 1000);
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      iat: now,
      exp: now + this.tokenTtlSeconds,
      jti: randomUUID(),
    };
    return {
      accessToken: this.signPayload(payload),
      tokenType: 'Bearer',
      expiresIn: this.tokenTtlSeconds,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        fullName: user.fullName,
        firstName: user.firstName,
        lastName: user.lastName,
        nickname: user.nickname,
      },
    };
  }

  async authenticate(authorizationHeader?: string): Promise<AuthenticatedUser> {
    if (!authorizationHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('A bearer token is required');
    }
    const token = authorizationHeader.slice(7);
    const payload = this.verifyToken(token);
    if (await this.prisma.revokedToken.findUnique({ where: { jti: payload.jti } })) {
      throw new UnauthorizedException('Access token has been revoked');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (
      !user ||
      !user.isActive ||
      user.email !== payload.email ||
      user.role !== payload.role
    ) {
      throw new UnauthorizedException('Invalid or inactive user');
    }
    return { id: user.id, email: user.email, role: user.role };
  }

  async logout(userId: number, authorizationHeader?: string) {
    if (!authorizationHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('A bearer token is required');
    }
    const token = authorizationHeader.slice(7);
    const payload = this.verifyToken(token);
    if (payload.sub !== userId) {
      throw new UnauthorizedException('Token subject does not match user');
    }
    await this.prisma.revokedToken.create({
      data: {
        jti: payload.jti,
        userId,
        expiresAt: new Date(payload.exp * 1000),
      },
    });
    return {
      message: 'Logged out successfully',
      userId,
    };
  }

  async changePassword(userId: number, input: ChangePasswordDto) {
    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
        select: { id: true },
      });
      await appendAuditEntry(tx, {
        userId,
        action: 'auth.password_changed',
        entityType: 'User',
        entityId: userId,
        details: { passwordChanged: true },
      });
    });
    return { message: 'Password changed successfully' };
  }

  private signPayload(payload: AccessTokenPayload) {
    const header = this.base64UrlEncode(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    );
    const body = this.base64UrlEncode(JSON.stringify(payload));
    const input = `${header}.${body}`;
    const signature = createHmac('sha256', this.signingSecret)
      .update(input)
      .digest('base64url');
    return `${input}.${signature}`;
  }

  private verifyToken(token: string): AccessTokenPayload {
    const [header, body, encodedSignature] = token.split('.');
    if (!header || !body || !encodedSignature) {
      throw new UnauthorizedException('Invalid access token');
    }
    let claims: Record<string, unknown>;
    try {
      const parsedHeader = JSON.parse(
        Buffer.from(header, 'base64url').toString('utf8'),
      );
      claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') {
        throw new Error('Unsupported token');
      }
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
    const expected = createHmac('sha256', this.signingSecret)
      .update(`${header}.${body}`)
      .digest();
    const provided = Buffer.from(encodedSignature, 'base64url');
    const now = Math.floor(Date.now() / 1000);
    if (
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected) ||
      typeof claims.sub !== 'number' ||
      typeof claims.email !== 'string' ||
      typeof claims.role !== 'string' ||
      typeof claims.iat !== 'number' ||
      typeof claims.exp !== 'number' ||
      typeof claims.jti !== 'string' ||
      claims.exp <= now ||
      claims.iat > now ||
      claims.exp - claims.iat > this.tokenTtlSeconds
    ) {
      throw new UnauthorizedException('Invalid or expired access token');
    }
    return claims as unknown as AccessTokenPayload;
  }

  private base64UrlEncode(value: string) {
    return Buffer.from(value, 'utf8').toString('base64url');
  }

  private prismaErrorCode(error: unknown) {
    return typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
      ? error.code
      : undefined;
  }
}
