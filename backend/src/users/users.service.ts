import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword } from '../auth/password';
import { AuthenticatedUser } from '../auth/auth.types';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateUserDto) {
    try {
      return await this.prisma.user.create({
        data: {
          fullName: input.fullName.trim(),
          email: input.email.trim().toLowerCase(),
          passwordHash: await hashPassword(input.password),
          role: input.role ?? 'member',
        },
        select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true },
      });
    } catch (error) {
      if (this.isPrismaCode(error, 'P2002')) throw new ConflictException('Email is already registered');
      throw error;
    }
  }

  findAll() {
    return this.prisma.user.findMany({
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true },
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    this.assertSelfOrAdmin(id, requester);
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async update(id: number, input: UpdateUserDto, requester: AuthenticatedUser) {
    this.assertSelfOrAdmin(id, requester);
    if (requester.role !== 'admin' && input.role !== undefined) {
      throw new ForbiddenException('Only administrators can change user roles');
    }
    try {
      return await this.prisma.user.update({
        where: { id },
        data: {
          ...(input.fullName !== undefined && { fullName: input.fullName.trim() }),
          ...(input.email !== undefined && { email: input.email.trim().toLowerCase() }),
          ...(input.password !== undefined && { passwordHash: await hashPassword(input.password) }),
          ...(input.role !== undefined && { role: input.role }),
        },
        select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true },
      });
    } catch (error) {
      if (this.isPrismaCode(error, 'P2025')) throw new NotFoundException('User not found');
      if (this.isPrismaCode(error, 'P2002')) throw new ConflictException('Email is already registered');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.user.update({
        where: { id },
        data: { isActive: false },
        select: { id: true, isActive: true },
      });
    } catch (error) {
      if (this.isPrismaCode(error, 'P2025')) throw new NotFoundException('User not found');
      throw error;
    }
  }

  private isPrismaCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }

  private assertSelfOrAdmin(id: number, requester: AuthenticatedUser) {
    if (requester.role !== 'admin' && requester.id !== id) {
      throw new ForbiddenException('You can only access your own user record');
    }
  }
}
