import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateContributiondueDto } from './dto/create-contributiondue.dto';
import { UpdateContributiondueDto } from './dto/update-contributiondue.dto';

@Injectable()
export class ContributionduesService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateContributiondueDto) {
    return this.prisma.contributionDue.create({
      data: { groupId: input.groupId, title: input.title.trim(), amount: input.amount, dueDate: new Date(input.dueDate), createdBy: input.createdBy },
    });
  }

  findAll() {
    return this.prisma.contributionDue.findMany({ orderBy: { dueDate: 'asc' } });
  }

  async findOne(id: number) {
    const item = await this.prisma.contributionDue.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Contribution due not found');
    return item;
  }

  async update(id: number, input: UpdateContributiondueDto) {
    try {
      return await this.prisma.contributionDue.update({
        where: { id },
        data: {
          ...(input.title !== undefined && { title: input.title.trim() }),
          ...(input.amount !== undefined && { amount: input.amount }),
          ...(input.dueDate !== undefined && { dueDate: new Date(input.dueDate) }),
        },
      });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Contribution due not found');
      throw error;
    }
  }

  async remove(id: number) {
    try {
      return await this.prisma.contributionDue.delete({ where: { id } });
    } catch (error) {
      if (this.isCode(error, 'P2025')) throw new NotFoundException('Contribution due not found');
      throw error;
    }
  }

  private isCode(error: unknown, code: string) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
  }
}
