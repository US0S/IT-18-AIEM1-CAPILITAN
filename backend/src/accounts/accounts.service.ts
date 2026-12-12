import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async lookup(identifier: string, requester: AuthenticatedUser) {
    const normalized = identifier.trim();
    if (!normalized) throw new BadRequestException('identifier is required');
    let account: any = await this.prisma.account.findFirst({
      where: {
        accountNumber: { equals: normalized, mode: 'insensitive' },
        status: { equals: 'active', mode: 'insensitive' },
      },
      include: { user: { select: { id: true, fullName: true, firstName: true, lastName: true, nickname: true, email: true, isActive: true } } },
    });
    if (!account) {
      const user = await this.prisma.user.findUnique({
        where: { email: normalized.toLowerCase() },
        select: { id: true, fullName: true, firstName: true, lastName: true, nickname: true, email: true, isActive: true, accounts: { where: { status: { equals: 'active', mode: 'insensitive' } }, take: 1 } },
      });
      if (user?.isActive && user.accounts[0]) account = { ...user.accounts[0], user };
    }
    if (!account?.user || !account.user.isActive || account.status.toLowerCase() !== 'active') {
      throw new NotFoundException('NexusBank account not found');
    }
    if (account.user.id === requester.id) {
      throw new BadRequestException('You cannot transfer funds to your own personal account.');
    }
    const recipientName = account.user.nickname ||
      [account.user.firstName, account.user.lastName].filter(Boolean).join(' ') ||
      account.user.fullName;
    return {
      found: true,
      accountNumber: account.accountNumber,
      recipientName,
    };
  }

  create(input: CreateAccountDto, requester: AuthenticatedUser) {
    if (requester.role === 'admin' || requester.id !== input.userId) {
      throw new ForbiddenException('You can only open an account for yourself');
    }
    return this.prisma.account.create({
      data: { userId: input.userId, accountNumber: input.accountNumber, status: input.status ?? 'active' },
    });
  }

  async findAll(requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot access personal accounts');
    }
    let accounts = await this.prisma.account.findMany({
      where: { userId: requester.id },
      orderBy: { id: 'asc' },
    });
    if (!accounts.some((account) => account.status === 'active')) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${requester.id} FOR UPDATE`;
        const active = await tx.account.findFirst({
          where: { userId: requester.id, status: 'active' },
        });
        if (!active) {
          await tx.account.create({
            data: {
              userId: requester.id,
              accountNumber: `NB-${randomUUID()}`,
              status: 'active',
            },
          });
        }
      });
      accounts = await this.prisma.account.findMany({
        where: { userId: requester.id },
        orderBy: { id: 'asc' },
      });
    }
    return accounts;
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot access personal accounts');
    }
    const item = await this.prisma.account.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Account not found');
    if (item.userId !== requester.id) {
      throw new ForbiddenException('You can only access your own account');
    }
    return item;
  }

  async update(id: number, input: UpdateAccountDto, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot modify personal accounts');
    }
    await this.findOne(id, requester);
    try {
      return await this.prisma.account.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Account not found');
      throw error;
    }
  }

  async remove(id: number, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot close personal accounts');
    }
    await this.findOne(id, requester);
    try {
      return await this.prisma.account.update({ where: { id }, data: { status: 'closed' } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Account not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
