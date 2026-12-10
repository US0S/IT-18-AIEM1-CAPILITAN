import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword } from '../auth/password';
import { AuthenticatedUser } from '../auth/auth.types';
import {
  hasListQuery,
  listPage,
  normalizeListQuery,
  type ListQuery,
} from '../common/list-query';
import { Prisma } from '../generated/prisma/client';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async createByAdmin(actorAdminId: number, input: CreateUserDto) {
    const email = input.email.trim().toLowerCase();
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const role = (input.role ?? 'ADMIN').toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(
        'An account with this email already exists.',
      );
    }

    const passwordHash = await hashPassword(input.password);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            fullName: `${firstName} ${lastName}`,
            firstName,
            lastName,
            nickname: input.nickname?.trim() || firstName,
            email,
            passwordHash,
            role,
            isActive: true,
          },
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
        await tx.account.create({
          data: {
            userId: created.id,
            accountNumber: `NB-${randomUUID()}`,
            status: 'active',
          },
        });
        await appendAuditEntry(tx, {
          userId: actorAdminId,
          action: 'CREATE_ADMIN_USER',
          entityType: 'User',
          entityId: created.id,
          details: { role },
        });
        return created;
      });
    } catch (error) {
      if (this.isPrismaCode(error, 'P2002')) {
        throw new ConflictException(
          'An account with this email already exists.',
        );
      }
      throw error;
    }
  }

  async findAll(query: ListQuery = {}) {
    const select = {
      id: true,
      fullName: true,
      firstName: true,
      lastName: true,
      nickname: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    } as const;
    if (!hasListQuery(query)) {
      return this.prisma.user.findMany({
        select,
        orderBy: { id: 'desc' },
      });
    }

    const { page, limit, skip, search } = normalizeListQuery(query);
    const clauses: Prisma.UserWhereInput[] = [];
    if (query.role?.trim()) {
      const role = query.role.trim().toLowerCase();
      if (!['admin', 'member'].includes(role)) {
        throw new BadRequestException('role must be ADMIN or MEMBER');
      }
      clauses.push({
        role: { equals: role, mode: 'insensitive' },
      });
    }
    if (query.status?.trim()) {
      const status = query.status.trim().toLowerCase();
      if (status === 'active') clauses.push({ isActive: true });
      else if (status === 'deactivated') clauses.push({ isActive: false });
      else throw new BadRequestException('status must be active or deactivated');
    }
    if (search) {
      clauses.push({
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { nickname: { contains: search, mode: 'insensitive' } },
          { fullName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    const where: Prisma.UserWhereInput = clauses.length ? { AND: clauses } : {};
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select,
        orderBy: { id: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return listPage(items, total, page, limit);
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
        memberships: {
          include: {
            group: {
              select: { id: true, name: true, status: true, balance: true },
            },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async getProfile(id: number, requester: AuthenticatedUser) {
    this.assertSelfOrAdmin(id, requester);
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
        role: true,
        isActive: true,
        createdAt: true,
        memberships: {
          include: {
            group: {
              select: { id: true, name: true, status: true, balance: true },
            },
          },
        },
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
    const isAdmin = requester.role.toLowerCase() === 'admin';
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
        ...(!isAdmin &&
          input.studentId !== undefined && {
            studentId: input.studentId.trim() || null,
          }),
        ...(!isAdmin &&
          input.program !== undefined && {
            program: input.program.trim() || null,
          }),
        ...(!isAdmin &&
          input.yearLevel !== undefined && {
            yearLevel: input.yearLevel.trim() || null,
          }),
        ...(!isAdmin &&
          input.bio !== undefined && { bio: input.bio.trim() || null }),
        ...(!isAdmin &&
          input.contactNumber !== undefined && {
            contactNumber: input.contactNumber.trim() || null,
          }),
        ...(!isAdmin &&
          input.address !== undefined && {
            address: input.address.trim() || null,
          }),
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
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
  }

  async setStatus(
    id: number,
    isActive: boolean,
    requester: AuthenticatedUser,
  ) {
    if (typeof isActive !== 'boolean') {
      throw new BadRequestException('isActive must be a boolean');
    }
    if (requester.role.toLowerCase() !== 'admin') {
      throw new ForbiddenException('Only administrators can change account status');
    }

    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${id} FOR UPDATE`;
      const target = await tx.user.findUnique({
        where: { id },
        select: { id: true, role: true, isActive: true },
      });
      if (!target) throw new NotFoundException('User not found');
      if (!isActive && target.role.toLowerCase() === 'admin') {
        throw new ForbiddenException(
          'Administrators cannot deactivate other administrator accounts.',
        );
      }
      if (!isActive && requester.id === id) {
        throw new ForbiddenException(
          'Administrators cannot deactivate their own account through user management.',
        );
      }
      if (target.isActive === isActive) {
        return { id: target.id, isActive: target.isActive };
      }

      const updated = await tx.user.update({
        where: { id },
        data: { isActive },
        select: { id: true, isActive: true },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: isActive ? 'ADMIN_REACTIVATE_USER' : 'ADMIN_DEACTIVATE_USER',
        entityType: 'User',
        entityId: id,
        details: { isActive, targetRole: target.role },
      });
      return updated;
    });
  }

  async update(id: number, input: UpdateUserDto, requester: AuthenticatedUser) {
    this.assertSelfOrAdmin(id, requester);
    if (requester.role.toLowerCase() !== 'admin' && input.role !== undefined) {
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

  async remove(id: number, requester: AuthenticatedUser) {
    return this.setStatus(id, false, requester);
  }

  private isPrismaCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }

  private assertSelfOrAdmin(id: number, requester: AuthenticatedUser) {
    if (requester.role.toLowerCase() !== 'admin' && requester.id !== id) {
      throw new ForbiddenException('You can only access your own user record');
    }
  }

  private assertSelf(id: number, requester: AuthenticatedUser) {
    if (requester.id !== id) {
      throw new ForbiddenException('You can only manage your own profile');
    }
  }
}
