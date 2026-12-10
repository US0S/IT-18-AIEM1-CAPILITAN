import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword } from '../auth/password';
import { AuthenticatedUser } from '../auth/auth.types';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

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
      select: {
        id: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    this.assertSelfOrAdmin(id, requester);
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async getProfile(id: number, requester: AuthenticatedUser) {
    this.assertSelf(id, requester);
    const profile = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        studentId: true,
        program: true,
        yearLevel: true,
        bio: true,
        contactNumber: true,
        address: true,
        email: true,
      },
    });
    if (!profile) throw new NotFoundException('User not found');
    return profile;
  }

  async updateProfile(
    id: number,
    input: UpdateProfileDto,
    requester: AuthenticatedUser,
  ) {
    this.assertSelf(id, requester);
    const current = await this.prisma.user.findUnique({
      where: { id },
      select: { firstName: true, lastName: true, fullName: true },
    });
    if (!current) throw new NotFoundException('User not found');
    const firstName = input.firstName?.trim() ?? current.firstName ?? '';
    const lastName = input.lastName?.trim() ?? current.lastName ?? '';
    return this.prisma.user.update({
      where: { id },
      data: {
        ...(input.nickname !== undefined && { nickname: input.nickname.trim() || null }),
        ...(input.firstName !== undefined && { firstName }),
        ...(input.lastName !== undefined && { lastName }),
        ...(input.firstName !== undefined || input.lastName !== undefined
          ? { fullName: `${firstName} ${lastName}`.trim() }
          : {}),
        ...(input.studentId !== undefined && { studentId: input.studentId.trim() || null }),
        ...(input.program !== undefined && { program: input.program.trim() || null }),
        ...(input.yearLevel !== undefined && { yearLevel: input.yearLevel.trim() || null }),
        ...(input.bio !== undefined && { bio: input.bio.trim() || null }),
        ...(input.contactNumber !== undefined && { contactNumber: input.contactNumber.trim() || null }),
        ...(input.address !== undefined && { address: input.address.trim() || null }),
      },
      select: {
        id: true,
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        studentId: true,
        program: true,
        yearLevel: true,
        bio: true,
        contactNumber: true,
        address: true,
        email: true,
      },
    });
  }

  async setStatus(id: number, isActive: boolean) {
    if (typeof isActive !== 'boolean') {
      throw new BadRequestException('isActive must be a boolean');
    }
    try {
      return await this.prisma.user.update({
        where: { id },
        data: { isActive },
        select: { id: true, isActive: true },
      });
    } catch (error) {
      if (this.isPrismaCode(error, 'P2025')) throw new NotFoundException('User not found');
      throw error;
    }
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

  private assertSelf(id: number, requester: AuthenticatedUser) {
    if (requester.id !== id) {
      throw new ForbiddenException('You can only manage your own profile');
    }
  }
}
