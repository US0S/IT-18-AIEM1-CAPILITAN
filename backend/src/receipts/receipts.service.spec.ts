import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { createMockPrismaService } from '../common/testing/test-mocks';
import { PrismaService } from '../prisma/prisma.service';
import { ReceiptsService } from './receipts.service';

describe('ReceiptsService', () => {
  let prisma: ReturnType<typeof createMockPrismaService>;
  let service: ReceiptsService;

  beforeEach(() => {
    prisma = createMockPrismaService();
    service = new ReceiptsService(prisma as unknown as PrismaService);
  });

  it('stores a valid PDF for a transaction the member owns', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 20,
      account: { userId: 7 },
      group: null,
      withdrawalRequest: null,
    });
    prisma.receipt.create.mockResolvedValue({
      id: 3,
      transactionId: 20,
      userId: 7,
      fileName: 'receipt.pdf',
      mimeType: 'application/pdf',
    });
    const contentBase64 = Buffer.from('%PDF-1.4\n%EOF').toString('base64');

    await service.create(
      {
        transactionId: 20,
        fileName: 'receipt.pdf',
        mimeType: 'application/pdf',
        contentBase64,
      },
      { id: 7, email: 'member@example.com', role: 'member' },
    );

    expect(prisma.receipt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          transactionId: 20,
          userId: 7,
          content: Buffer.from(contentBase64, 'base64'),
        }),
      }),
    );
  });

  it('rejects a receipt uploaded by a user without transaction access', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 20,
      account: { userId: 8 },
      group: null,
      withdrawalRequest: null,
    });

    await expect(
      service.create(
        {
          transactionId: 20,
          fileName: 'receipt.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from('%PDF-1.4').toString('base64'),
        },
        { id: 7, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.receipt.create).not.toHaveBeenCalled();
  });

  it('rejects content with a MIME type that does not match its signature', async () => {
    prisma.transaction.findUnique.mockResolvedValue({
      id: 20,
      account: { userId: 7 },
      group: null,
      withdrawalRequest: null,
    });

    await expect(
      service.create(
        {
          transactionId: 20,
          fileName: 'receipt.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from('not a PDF').toString('base64'),
        },
        { id: 7, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
