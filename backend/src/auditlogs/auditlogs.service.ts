import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { appendAuditEntry, auditEntryHash } from './audit-chain';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import {
  hasListQuery,
  listPage,
  normalizeListQuery,
  type ListQuery,
} from '../common/list-query';
import { CreateAuditlogDto } from './dto/create-auditlog.dto';
import { UpdateAuditlogDto } from './dto/update-auditlog.dto';

@Injectable()
export class AuditlogsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateAuditlogDto, requester: AuthenticatedUser) {
    return this.prisma.$transaction((tx) =>
      appendAuditEntry(tx, {
        userId: requester.id,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        details: {},
      }),
    );
  }

  async findAll(query: ListQuery = {}) {
    const select = {
      id: true,
      userId: true,
      action: true,
      entityType: true,
      entityId: true,
      hash: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          fullName: true,
          firstName: true,
          lastName: true,
          nickname: true,
          role: true,
        },
      },
    } as const;
    if (!hasListQuery(query)) {
      return this.prisma.auditLog.findMany({
        select,
        orderBy: { createdAt: 'desc' },
      });
    }

    const { page, limit, skip, search } = normalizeListQuery(query);
    const clauses: Prisma.AuditLogWhereInput[] = [];
    if (query.action?.trim()) {
      clauses.push({
        action: { contains: query.action.trim(), mode: 'insensitive' },
      });
    }
    if (query.entityType?.trim()) {
      clauses.push({
        entityType: { equals: query.entityType.trim(), mode: 'insensitive' },
      });
    }
    if (search) {
      const searchConditions: Prisma.AuditLogWhereInput[] = [
        { action: { contains: search, mode: 'insensitive' } },
        { entityType: { contains: search, mode: 'insensitive' } },
        { user: { fullName: { contains: search, mode: 'insensitive' } } },
        { user: { firstName: { contains: search, mode: 'insensitive' } } },
        { user: { lastName: { contains: search, mode: 'insensitive' } } },
        { user: { nickname: { contains: search, mode: 'insensitive' } } },
      ];
      const entityId = Number(search);
      if (Number.isSafeInteger(entityId)) searchConditions.push({ entityId });
      clauses.push({ OR: searchConditions });
    }
    const where: Prisma.AuditLogWhereInput = clauses.length
      ? { AND: clauses }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        select,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return listPage(items, total, page, limit);
  }

  async findOne(id: number) {
    const item = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Audit log not found');
    return item;
  }

  async verify() {
    const entries = await this.prisma.auditLog.findMany({
      orderBy: { id: 'asc' },
    });
    let previousHash: string | null = null;
    for (const entry of entries) {
      if (entry.previousHash !== previousHash || !entry.hash) {
        return { valid: false, checked: entries.length, brokenAtId: entry.id };
      }
      const expectedHash = auditEntryHash(
        {
          userId: entry.userId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          details: (entry.details ?? {}) as Record<string, never>,
        },
        previousHash,
      );
      if (entry.hash !== expectedHash) {
        return { valid: false, checked: entries.length, brokenAtId: entry.id };
      }
      previousHash = entry.hash;
    }
    return { valid: true, checked: entries.length, brokenAtId: null };
  }

  update(_id: number, _input: UpdateAuditlogDto) {
    throw new ConflictException('Audit log entries are immutable');
  }

  remove(_id: number) {
    throw new ConflictException('Audit log entries are immutable');
  }
}
