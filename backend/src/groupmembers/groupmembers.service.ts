import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGroupmemberDto } from './dto/create-groupmember.dto';
import { UpdateGroupmemberDto } from './dto/update-groupmember.dto';

@Injectable()
export class GroupmembersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateGroupmemberDto) {
    try {
      return await this.prisma.groupMember.create({
        data: { groupId: input.groupId, userId: input.userId, role: input.role ?? 'member' },
      });
    } catch (error) {
      if (this.isCode(error, 'P2002')) throw new ConflictException('User is already a member');
      throw error;
    }
  }

  findAll() {
    return this.prisma.groupMember.findMany({ include: { user: true, group: true }, orderBy: { id: 'asc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.groupMember.findUnique({ where: { id }, include: { user: true, group: true } });
    if (!item) throw new NotFoundException('Group member not found');
    return item;
  }

  async update(id: number, input: UpdateGroupmemberDto) {
    try {
      return await this.prisma.groupMember.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group member not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.groupMember.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Group member not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
