import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGroupwalletDto } from './dto/create-groupwallet.dto';
import { UpdateGroupwalletDto } from './dto/update-groupwallet.dto';

@Injectable()
export class GroupwalletsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateGroupwalletDto) {
    try {
      return await this.prisma.groupWallet.create({
        data: {
          name: input.name.trim(),
          ownerId: input.ownerId,
          inviteCode: input.inviteCode.trim(),
          approvalsRequired: input.approvalsRequired ?? 2,
          members: { create: { userId: input.ownerId, role: 'owner' } },
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) throw new ConflictException('Invite code is already in use');
      throw error;
    }
  }

  findAll() {
    return this.prisma.groupWallet.findMany({ include: { members: true }, orderBy: { id: 'asc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.groupWallet.findUnique({ where: { id }, include: { members: true } });
    if (!item) throw new NotFoundException('Group wallet not found');
    return item;
  }

  async update(id: number, input: UpdateGroupwalletDto) {
    try {
      return await this.prisma.groupWallet.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group wallet not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.groupWallet.update({ where: { id }, data: { status: 'closed' } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group wallet not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
