import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGroupwalletDto } from './dto/create-groupwallet.dto';
import { UpdateGroupwalletDto } from './dto/update-groupwallet.dto';

@Injectable()
export class GroupwalletsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateGroupwalletDto, requester: AuthenticatedUser) {
    const ownerId = requester.id;
    try {
      return await this.prisma.groupWallet.create({
        data: {
          name: input.name.trim(),
          ownerId,
          inviteCode: input.inviteCode.trim(),
          approvalsRequired: input.approvalsRequired ?? 2,
          members: { create: { userId: ownerId, role: 'owner' } },
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) throw new ConflictException('Invite code is already in use');
      throw error;
    }
  }

  findAll(requester: AuthenticatedUser) {
    return this.prisma.groupWallet.findMany({
      where: requester.role === 'admin' ? undefined : { members: { some: { userId: requester.id } } },
      include: { members: true },
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    const item = await this.prisma.groupWallet.findUnique({ where: { id }, include: { members: true } });
    if (!item) throw new NotFoundException('Group wallet not found');
    if (requester.role !== 'admin' && !item.members.some((member) => member.userId === requester.id)) {
      throw new ForbiddenException('You must be a wallet member to access this wallet');
    }
    return item;
  }

  async update(id: number, input: UpdateGroupwalletDto, requester: AuthenticatedUser) {
    const wallet = await this.findOne(id, requester);
    if (requester.role !== 'admin' && wallet.ownerId !== requester.id) {
      throw new ForbiddenException('Only the wallet owner can update wallet settings');
    }
    try {
      return await this.prisma.groupWallet.update({
        where: { id },
        data: {
          ...(input.name !== undefined && { name: input.name.trim() }),
          ...(input.inviteCode !== undefined && { inviteCode: input.inviteCode.trim() }),
          ...(input.approvalsRequired !== undefined && { approvalsRequired: input.approvalsRequired }),
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group wallet not found');
      throw error;
    }
  }

  async remove(id: number, requester: AuthenticatedUser) {
    const wallet = await this.findOne(id, requester);
    if (requester.role !== 'admin' && wallet.ownerId !== requester.id) {
      throw new ForbiddenException('Only the wallet owner can deactivate the wallet');
    }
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
