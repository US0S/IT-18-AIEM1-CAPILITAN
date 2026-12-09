import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAuditlogDto } from './dto/create-auditlog.dto';
import { UpdateAuditlogDto } from './dto/update-auditlog.dto';

@Injectable()
export class AuditlogsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateAuditlogDto) {
    return this.prisma.auditLog.create({ data: input });
  }

  findAll() {
    return this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.auditLog.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Audit log not found');
    return item;
  }

  async update(id: number, input: UpdateAuditlogDto) {
    try {
      return await this.prisma.auditLog.update({ where: { id }, data: input });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Audit log not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.auditLog.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Audit log not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
