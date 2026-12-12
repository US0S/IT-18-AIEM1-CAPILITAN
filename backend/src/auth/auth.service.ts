import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import Redis from 'ioredis';
import nodemailer from 'nodemailer';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { hashPassword, verifyPassword } from './password';
import { AccessTokenPayload, AuthenticatedUser } from './auth.types';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { Prisma } from '../generated/prisma/client';
import { LoginOtpDto, VerifyLoginOtpDto } from './dto/login-otp.dto';

const DEFAULT_TOKEN_TTL_SECONDS = 900;

@Injectable()
export class AuthService {
  private readonly signingSecret: string;
  private readonly tokenTtlSeconds: number;
  private readonly otpStore = new Map<string, { otpHash: string; expiresAt: number }>();
  private readonly redis: Redis | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const redisUrl = this.config.get<string>('REDIS_URL');
    this.redis = redisUrl ? new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 0 }) : null;
    if (this.redis) void this.redis.connect().catch(() => undefined);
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

  async getMe(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        email: true,
        role: true,
        isActive: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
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

  async requestLoginOtp(input: LoginOtpDto) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        isActive: true,
      },
    });
    if (
      !user ||
      !(await verifyPassword(input.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.isActive) {
      throw new ForbiddenException(
        'This account is inactive. Reactivate it before requesting a sign-in code.',
      );
    }
    const otp = String(
      Math.floor(100000 + Math.random() * 900000),
    );
    const otpHash = createHash('sha256')
      .update(`${user.id}:LOGIN:${otp}`)
      .digest('hex');
    await this.prisma.emailVerification.deleteMany({
      where: { userId: user.id, consumedAt: null },
    });
    await this.prisma.emailVerification.create({
      data: {
        userId: user.id,
        email,
        otpHash,
        purpose: 'LOGIN',
        attempts: 0,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });
    await appendAuditEntry(this.prisma, {
      userId: user.id,
      action: 'LOGIN_OTP_REQUESTED',
      entityType: 'User',
      entityId: user.id,
      details: { email },
    });
    return {
      sent: true,
      message: 'A 6-digit verification code has been sent.',
      expiresInSeconds: 300,
      ...((this.config.get('NODE_ENV') !== 'production' ||
        this.config.get('DEMO_MODE') !== 'false')
        ? { devOtp: otp }
        : {}),
    };
  }

  async verifyLoginOtp(input: VerifyLoginOtpDto) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        role: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        isActive: true,
      },
    });
    if (
      !user ||
      !(await verifyPassword(input.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.isActive) {
      throw new ForbiddenException('This account is inactive.');
    }
    const otpHash = createHash('sha256')
      .update(`${user.id}:LOGIN:${input.otp}`)
      .digest('hex');
    await this.prisma.$transaction(async (tx) => {
      const record = await tx.emailVerification.findFirst({
        where: {
          userId: user.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
          otpHash,
        },
        orderBy: { id: 'desc' },
      });
      if (!record) {
        throw new UnauthorizedException('Invalid or expired sign-in OTP');
      }
      await tx.emailVerification.update({
        where: { id: record.id },
        data: { consumedAt: new Date(), verifiedAt: new Date() },
      });
      await appendAuditEntry(tx, {
        userId: user.id,
        action: 'LOGIN_OTP_VERIFIED',
        entityType: 'User',
        entityId: user.id,
        details: { email },
      });
    });
    return this.createLoginResponse(user);
  }

  async login(input: LoginDto) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (
      !user ||
      !(await verifyPassword(input.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      const lastDeactivation = await this.findLatestDeactivation(
        this.prisma,
        user.id,
      );
      if (lastDeactivation?.action === 'ADMIN_DEACTIVATE_USER') {
        throw new ForbiddenException(
          'This account was deactivated by a system administrator. Please contact an admin to restore access.',
        );
      }
      if (lastDeactivation?.action === 'SELF_DEACTIVATE_ACCOUNT') {
        return {
          requiresReactivation: true as const,
          email: user.email,
          message:
            'Your account is currently deactivated. Confirm below to reactivate and sign in.',
        };
      }
      throw new UnauthorizedException('This account is inactive');
    }

    return this.createLoginResponse(user);
  }

  async forgotPassword(input: ForgotPasswordDto) {
    const email = input.email.trim().toLowerCase();
    const response = {
      message:
        'If an account exists for that email, a 6-digit verification code has been sent.',
    } as { message: string; devOtp?: string };

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) return response;

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const otpHash = createHash('sha256').update(`${email}:${otp}`).digest('hex');
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerification.create({
        data: {
          userId: user.id,
          email,
          otpHash,
          purpose: 'PASSWORD_RESET',
          attempts: 0,
          expiresAt,
        },
      });
      await appendAuditEntry(tx, {
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'User',
        entityId: user.id,
        details: { email, expiresAt: expiresAt.toISOString() },
      });
    });
    const key = `nexusbank:password-reset:${email}`;
    this.otpStore.set(key, { otpHash, expiresAt: expiresAt.getTime() });
    if (this.redis) {
      await this.redis.set(key, otpHash, 'EX', 300).catch(() => undefined);
    }

    const smtpHost = this.config.get<string>('SMTP_HOST');
    if (smtpHost) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(this.config.get<string>('SMTP_PORT') ?? 1025),
        secure: false,
        auth:
          this.config.get<string>('SMTP_USER') ||
          this.config.get<string>('SMTP_PASS')
            ? {
                user: this.config.get<string>('SMTP_USER'),
                pass: this.config.get<string>('SMTP_PASS'),
              }
            : undefined,
      });
      await transporter.sendMail({
        from: this.config.get<string>('SMTP_FROM') ?? 'NexusBank <no-reply@nexusbank.local>',
        to: email,
        subject: 'NexusBank password reset code',
        text: `Your NexusBank password reset code is ${otp}. It expires in 5 minutes.`,
      }).catch(() => undefined);
    }

    if (this.config.get<string>('NODE_ENV') !== 'production') {
      response.devOtp = otp;
    }
    return response;
  }

  async resetPassword(input: ResetPasswordDto) {
    const email = input.email.trim().toLowerCase();
    const otpHash = createHash('sha256')
      .update(`${email}:${input.otp}`)
      .digest('hex');
    const key = `nexusbank:password-reset:${email}`;
    const stored = this.otpStore.get(key);
    const redisHash = this.redis
      ? await this.redis.get(key).catch(() => null)
      : null;
    const effectiveHash = redisHash ?? stored?.otpHash;

    const verification = await this.prisma.emailVerification.findFirst({
      where: {
        email,
        otpHash,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      include: { user: true },
    });
    if (
      !verification ||
      !effectiveHash ||
      effectiveHash !== otpHash ||
      verification.expiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException('The verification code is invalid or has expired');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${verification.userId} FOR UPDATE`;
      await tx.user.update({
        where: { id: verification.userId },
        data: { passwordHash },
      });
      await tx.emailVerification.update({
        where: { id: verification.id },
        data: { consumedAt: new Date(), verifiedAt: new Date() },
      });
      await appendAuditEntry(tx, {
        userId: verification.userId,
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'User',
        entityId: verification.userId,
        details: { email },
      });
    });
    this.otpStore.delete(key);
    if (this.redis) await this.redis.del(key).catch(() => undefined);
    return { reset: true };
  }

  async deactivateSelf(
    userId: number,
    currentPassword: string,
    authorizationHeader?: string,
  ) {
    if (!authorizationHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('A bearer token is required');
    }
    const payload = this.verifyToken(authorizationHeader.slice(7));
    if (payload.sub !== userId) {
      throw new UnauthorizedException('Token subject does not match user');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('User not found');
      if (user.role.toLowerCase() === 'admin') {
        throw new ForbiddenException(
          'Administrators cannot deactivate their accounts through this flow',
        );
      }
      if (!user.isActive) {
        throw new ConflictException('This account is already deactivated');
      }
      if (!(await verifyPassword(currentPassword, user.passwordHash))) {
        throw new UnauthorizedException('Current password is incorrect');
      }

      await tx.user.update({
        where: { id: userId },
        data: { isActive: false },
        select: { id: true },
      });
      await appendAuditEntry(tx, {
        userId,
        action: 'SELF_DEACTIVATE_ACCOUNT',
        entityType: 'User',
        entityId: userId,
        details: { deactivatedBy: 'self' },
      });
      await tx.revokedToken.create({
        data: {
          jti: payload.jti,
          userId,
          expiresAt: new Date(payload.exp * 1000),
        },
      });
    });

    return { message: 'Your account has been deactivated' };
  }

  async reactivateSelf(input: LoginDto) {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (user.isActive) return this.createLoginResponse(user);

    const reactivated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${user.id} FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: user.id } });
      if (!current) throw new NotFoundException('User not found');
      if (current.isActive) return current;

      const lastDeactivation = await this.findLatestDeactivation(tx, user.id);
      if (lastDeactivation?.action === 'ADMIN_DEACTIVATE_USER') {
        throw new ForbiddenException(
          'This account was deactivated by a system administrator. Please contact an admin to restore access.',
        );
      }
      if (lastDeactivation?.action !== 'SELF_DEACTIVATE_ACCOUNT') {
        throw new ForbiddenException(
          'This account is not eligible for self-reactivation',
        );
      }
      if (!(await verifyPassword(input.password, current.passwordHash))) {
        throw new UnauthorizedException('Invalid email or password');
      }

      const updated = await tx.user.update({
        where: { id: user.id },
        data: { isActive: true },
      });
      await appendAuditEntry(tx, {
        userId: user.id,
        action: 'SELF_REACTIVATE_ACCOUNT',
        entityType: 'User',
        entityId: user.id,
        details: { reactivatedBy: 'self' },
      });
      return updated;
    });

    return this.createLoginResponse(reactivated);
  }

  private createLoginResponse(user: {
    id: number;
    email: string;
    role: string;
    fullName: string;
    firstName: string | null;
    lastName: string | null;
    nickname: string | null;
  }) {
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

  private async findLatestDeactivation(
    client: Pick<Prisma.TransactionClient, 'auditLog'>,
    userId: number,
  ) {
    return await client.auditLog.findFirst({
      where: {
        entityType: 'User',
        entityId: userId,
        action: {
          in: ['ADMIN_DEACTIVATE_USER', 'SELF_DEACTIVATE_ACCOUNT'],
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { action: true },
    });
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
