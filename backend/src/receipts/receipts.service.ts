import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { CreateReceiptDto } from './dto/create-receipt.dto';

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const FILE_SIGNATURES: Record<string, (content: Buffer) => boolean> = {
  'application/pdf': (content) => content.subarray(0, 5).toString() === '%PDF-',
  'image/png': (content) =>
    content
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  'image/jpeg': (content) =>
    content.length >= 3 &&
    content[0] === 0xff &&
    content[1] === 0xd8 &&
    content[2] === 0xff,
};

@Injectable()
export class ReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateReceiptDto, requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot create transaction receipts');
    }
    const transaction = await this.prisma.transaction.findUnique({
      where: { id: input.transactionId },
      include: {
        account: { select: { userId: true } },
        group: { include: { members: { select: { userId: true } } } },
        withdrawalRequest: { select: { requestedBy: true } },
      },
    });
    if (!transaction) throw new NotFoundException('Transaction not found');
    const canAccess =
      transaction.account?.userId === requester.id ||
      transaction.group?.members.some(
        (member) => member.userId === requester.id,
      ) === true ||
      transaction.withdrawalRequest?.requestedBy === requester.id;
    if (!canAccess) {
      throw new ForbiddenException(
        'You can only upload receipts for transactions you can access',
      );
    }

    const content = Buffer.from(input.contentBase64, 'base64');
    if (
      content.length === 0 ||
      content.length > MAX_RECEIPT_BYTES ||
      content.toString('base64') !== input.contentBase64
    ) {
      throw new BadRequestException(
        'Receipt content must be valid base64 and no larger than 5 MB',
      );
    }
    if (!FILE_SIGNATURES[input.mimeType](content)) {
      throw new BadRequestException(
        'Receipt content does not match its MIME type',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.receipt.create({
        data: {
          transactionId: input.transactionId,
          userId: requester.id,
          fileName: input.fileName,
          mimeType: input.mimeType,
          content,
        },
        select: {
          id: true,
          transactionId: true,
          userId: true,
          fileName: true,
          mimeType: true,
          createdAt: true,
        },
      });
      await appendAuditEntry(tx, {
        userId: requester.id,
        action: 'receipt.uploaded',
        entityType: 'Receipt',
        entityId: receipt.id,
        details: { transactionId: input.transactionId },
      });
      return receipt;
    });
  }

  findAll(requester: AuthenticatedUser) {
    return this.prisma.receipt.findMany({
      where: requester.role === 'admin' ? undefined : { userId: requester.id },
      select: {
        id: true,
        transactionId: true,
        userId: true,
        fileName: true,
        mimeType: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async download(id: number, requester: AuthenticatedUser) {
    const receipt = await this.prisma.receipt.findUnique({ where: { id } });
    if (!receipt) throw new NotFoundException('Receipt not found');
    if (requester.role !== 'admin' && receipt.userId !== requester.id) {
      throw new ForbiddenException('You can only download your own receipts');
    }
    return receipt;
  }
}
