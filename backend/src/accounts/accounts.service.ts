import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateAccountDto, requester: AuthenticatedUser) {
    if (requester.role !== 'admin' && requester.id !== input.userId) {
      throw new ForbiddenException('You can only open an account for yourself');
    }
    return this.prisma.account.create({
      data: { userId: input.userId, accountNumber: input.accountNumber, status: input.status ?? 'active' },
    });
  }

  findAll(requester: AuthenticatedUser) {
    return this.prisma.account.findMany({
      where: requester.role === 'admin' ? undefined : { userId: requester.id },
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.account.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Account not found');
    if (requester.role !== 'admin' && item.userId !== requester.id) {
      throw new ForbiddenException('You can only access your own account');
    }
    return item;
  }

  async update(id: number, input: UpdateAccountDto, requester: AuthenticatedUser) {
    await this.findOne(id, requester);
    try {
      return await this.prisma.account.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Account not found');
      throw error;
    }
  }

  async remove(id: number, requester: AuthenticatedUser) {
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
