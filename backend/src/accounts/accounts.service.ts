import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateAccountDto) {
    return this.prisma.account.create({
      data: { userId: input.userId, accountNumber: input.accountNumber, status: input.status ?? 'active' },
    });
  }

  findAll() {
    return this.prisma.account.findMany({ orderBy: { id: 'asc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.account.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Account not found');
    return item;
  }

  async update(id: number, input: UpdateAccountDto) {
    try {
      return await this.prisma.account.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Account not found');
      throw error;
    }
  }

  async remove(id: number) {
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
