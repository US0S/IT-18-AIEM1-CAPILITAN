import {
  BadGatewayException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { jest } from '@jest/globals';
import {
  createMockConfigService,
  createMockPrismaService,
} from '../common/testing/test-mocks';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { XenditWebhookDto } from './dto/xendit-webhook.dto';
import { XenditService } from './xendit.service';

describe('XenditService', () => {
  let service: XenditService;
  let prisma: ReturnType<typeof createMockPrismaService>;
  let configMock: ReturnType<typeof createMockConfigService>;

  beforeEach(async () => {
    prisma = createMockPrismaService();
    configMock = createMockConfigService({
      XENDIT_WEBHOOK_TOKEN: 'test-callback-token',
      FRONTEND_URL: 'http://localhost:3001',
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        XenditService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    service = module.get<XenditService>(XenditService);
  });

  it('is defined with mocked dependencies', () => {
    expect(service).toBeDefined();
  });

  it('fails clearly when Xendit credentials are not configured', async () => {
    await expect(service.getBalance()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('creates a cash-in checkout with a resolved personal account and Xendit channel code', async () => {
    configMock.get.mockImplementation((key: string) => {
      if (key === 'XENDIT_SECRET_KEY') return 'test-secret';
      if (key === 'FRONTEND_URL') return 'http://localhost:3001';
      return 'test-callback-token';
    });
    const ledger = {
      id: 21,
      referenceNo: 'CI-21',
      type: 'cash_in',
      amount: new Prisma.Decimal(10000),
      paymentStatus: PaymentStatus.PENDING,
      paymentChannel: 'GCASH',
      paymentReturnUrl:
        'http://localhost:3001/deposit?status=success&referenceNo=CI-21',
      accountId: 3,
      idempotencyKey: 'cash-in-test-uuid',
    };
    prisma.account.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      status: 'active',
    });
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.transaction.create.mockResolvedValue(ledger);
    prisma.transaction.update.mockResolvedValue({
      ...ledger,
      providerId: 'inv-21',
      checkoutUrl: 'https://checkout-staging.xendit.co/test',
    });
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'inv-21',
          invoice_url: 'https://checkout-staging.xendit.co/test',
        }),
        { status: 200 },
      ),
    );

    try {
      await expect(
        service.cashIn(
          3,
          { amount: 10000, paymentMethod: 'GCASH' },
          'cash-in-test-uuid',
          { id: 7, email: 'member@example.com', role: 'member' },
        ),
      ).resolves.toMatchObject({
        invoiceId: 'inv-21',
        invoiceUrl: 'https://checkout-staging.xendit.co/test',
      });
      const request = fetch.mock.calls[0][1] as RequestInit;
      expect(JSON.parse(String(request.body))).toMatchObject({
        amount: 10000,
        currency: 'PHP',
        external_id: 'CI-21',
        success_redirect_url:
          'http://localhost:3001/deposit?status=success&referenceNo=CI-21',
        failure_redirect_url:
          'http://localhost:3001/deposit?status=failed&referenceNo=CI-21',
        payment_methods: ['GCASH'],
      });
      expect(new Headers(request.headers).get('Idempotency-key')).toBe(
        'cash-in-test-uuid',
      );
      expect(request.method).toBe('POST');
      expect(new Headers(request.headers).get('Authorization')).toBe(
        `Basic ${Buffer.from('test-secret:').toString('base64')}`,
      );
      expect(fetch.mock.calls[0][0]).toContain('/v2/invoices');
    } finally {
      fetch.mockRestore();
    }
  });

  it('auto-settles an accepted payout only with explicit sandbox configuration', async () => {
    configMock.get.mockImplementation((key: string) => {
      const values: Record<string, string> = {
        XENDIT_SECRET_KEY: 'xnd_development_test-secret',
        XENDIT_API_URL: 'https://api.xendit.co',
        NODE_ENV: 'development',
        XENDIT_SANDBOX_AUTO_SETTLE: 'true',
        PAYOUT_IDEMPOTENCY_HMAC_KEY: 'test-payout-fingerprint-key',
      };
      return values[key];
    });
    const pending = {
      id: 41,
      referenceNo: 'CO-test',
      type: 'cash_out',
      amount: new Prisma.Decimal(100),
      paymentStatus: PaymentStatus.PENDING,
      accountId: 3,
      providerId: 'po-test',
    };
    const completed = {
      ...pending,
      paymentStatus: PaymentStatus.COMPLETED,
      status: 'success',
    };
    prisma.user.findUnique.mockResolvedValue({
      nickname: 'Member',
      firstName: 'Test',
      lastName: 'Member',
      fullName: 'Test Member',
      contactNumber: '09171234567',
    });
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.account.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      balance: new Prisma.Decimal(500),
      status: 'active',
    });
    prisma.account.findUniqueOrThrow.mockResolvedValue({ id: 3, userId: 7 });
    prisma.transaction.create.mockResolvedValue({
      ...pending,
      paymentStatus: PaymentStatus.PENDING,
      idempotencyKey: 'cash-out-test-key',
    });
    prisma.transaction.findUniqueOrThrow
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(completed);
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'po-test', status: 'ACCEPTED' }), {
        status: 200,
      }),
    );

    try {
      await expect(
        service.cashOut(
          3,
          100,
          {
            amount: 100,
            channelCode: 'PH_GCASH',
            accountHolderName: 'Member',
            accountNumber: '09171234567',
          },
          'cash-out-test-key',
          { id: 7, email: 'member@example.com', role: 'member' },
        ),
      ).resolves.toMatchObject({ paymentStatus: PaymentStatus.COMPLETED });
      expect(prisma.account.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { balance: { decrement: new Prisma.Decimal(100) } },
        }),
      );
      expect(prisma.transaction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            paymentStatus: PaymentStatus.COMPLETED,
            status: 'success',
          }),
        }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'ACCOUNT_WITHDRAWAL_COMPLETED' }),
        }),
      );
    } finally {
      fetch.mockRestore();
    }
  });

  it('does not auto-settle accepted payouts in production', async () => {
    configMock.get.mockImplementation((key: string) => {
      const values: Record<string, string> = {
        XENDIT_SECRET_KEY: 'xnd_development_test-secret',
        XENDIT_API_URL: 'https://api.xendit.co',
        NODE_ENV: 'production',
        XENDIT_SANDBOX_AUTO_SETTLE: 'true',
        PAYOUT_IDEMPOTENCY_HMAC_KEY: 'test-payout-fingerprint-key',
      };
      return values[key];
    });
    const pending = {
      id: 42,
      referenceNo: 'CO-production-test',
      type: 'cash_out',
      amount: new Prisma.Decimal(100),
      paymentStatus: PaymentStatus.PENDING,
      accountId: 3,
      providerId: 'po-production-test',
      idempotencyKey: 'cash-out-production-key',
    };
    prisma.user.findUnique.mockResolvedValue({
      fullName: 'Test Member',
      firstName: 'Test',
      lastName: 'Member',
    });
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.account.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      balance: new Prisma.Decimal(500),
      status: 'active',
    });
    prisma.account.findUniqueOrThrow.mockResolvedValue({ id: 3, userId: 7 });
    prisma.transaction.create.mockResolvedValue(pending);
    prisma.transaction.findUniqueOrThrow
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(pending);
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'po-production-test', status: 'ACCEPTED' }), {
        status: 200,
      }),
    );

    try {
      await expect(
        service.cashOut(
          3,
          100,
          {
            amount: 100,
            channelCode: 'PH_GCASH',
            accountHolderName: 'Member',
            accountNumber: '09171234567',
          },
          'cash-out-production-key',
          { id: 7, email: 'member@example.com', role: 'member' },
        ),
      ).resolves.toMatchObject({ paymentStatus: PaymentStatus.PENDING });
      expect(prisma.transaction.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            paymentStatus: PaymentStatus.COMPLETED,
          }),
        }),
      );
    } finally {
      fetch.mockRestore();
    }
  });

  it('refunds a pending cash-out when provider reconciliation reports failure', async () => {
    configMock.get.mockImplementation((key: string) => {
      const values: Record<string, string> = {
        XENDIT_SECRET_KEY: 'xnd_development_test-secret',
        XENDIT_API_URL: 'https://api.xendit.co',
        NODE_ENV: 'production',
      };
      return values[key];
    });
    const pending = {
      id: 43,
      referenceNo: 'CO-failed-reconcile',
      type: 'cash_out',
      amount: new Prisma.Decimal(100),
      paymentStatus: PaymentStatus.PENDING,
      accountId: 3,
      providerId: 'po-failed-reconcile',
    };
    prisma.account.findMany.mockResolvedValue([{ id: 3 }]);
    prisma.transaction.findMany.mockResolvedValue([pending]);
    prisma.transaction.count.mockResolvedValue(0);
    prisma.transaction.findUniqueOrThrow.mockResolvedValue(pending);
    prisma.account.findUniqueOrThrow.mockResolvedValue({ id: 3, userId: 7 });
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ id: 'po-failed-reconcile', status: 'FAILED' }),
        { status: 200 },
      ),
    );

    try {
      await expect(
        service.reconcileCashOuts({
          id: 7,
          email: 'member@example.com',
          role: 'member',
        }),
      ).resolves.toMatchObject({ reconciled: 1, pending: 0 });
      expect(fetch.mock.calls[0][0]).toContain(
        '/v2/payouts/po-failed-reconcile',
      );
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 3 },
        data: { balance: { increment: pending.amount } },
      });
      expect(prisma.transaction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 43 },
          data: expect.objectContaining({
            paymentStatus: PaymentStatus.FAILED,
            status: 'failed',
          }),
        }),
      );
    } finally {
      fetch.mockRestore();
    }
  });

  it('rejects a provider response that has no usable checkout URL', async () => {
    configMock.get.mockImplementation((key: string) => {
      if (key === 'XENDIT_SECRET_KEY') return 'test-secret';
      if (key === 'FRONTEND_URL') return 'http://localhost:3001';
      return 'test-callback-token';
    });
    const ledger = {
      id: 22,
      referenceNo: 'CI-22',
      type: 'cash_in',
      amount: new Prisma.Decimal(100),
      paymentStatus: PaymentStatus.PENDING,
      paymentChannel: 'GCASH',
      paymentReturnUrl:
        'http://localhost:3001/deposit?status=success&referenceNo=CI-22',
      accountId: 3,
      idempotencyKey: 'cash-in-no-url',
    };
    prisma.account.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      status: 'active',
    });
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.transaction.create.mockResolvedValue(ledger);
    prisma.transaction.findUniqueOrThrow.mockResolvedValue(ledger);
    prisma.account.findUniqueOrThrow.mockResolvedValue({ id: 3, userId: 7 });
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'inv-no-url' }), {
        status: 200,
      }),
    );

    try {
      await expect(
        service.cashIn(
          3,
          { amount: 100, paymentMethod: 'GCASH' },
          'cash-in-no-url',
          { id: 7, email: 'member@example.com', role: 'member' },
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            paymentStatus: PaymentStatus.FAILED,
            status: 'failed',
            statusNote:
              'Xendit did not return a valid invoice ID and checkout URL.',
          },
        }),
      );
    } finally {
      fetch.mockRestore();
    }
  });

  it('rejects localhost payment return URLs in production', async () => {
    configMock.get.mockImplementation((key: string) => {
      const values: Record<string, string> = {
        XENDIT_SECRET_KEY: 'test-secret',
        FRONTEND_URL: 'http://localhost:3001',
        NODE_ENV: 'production',
      };
      return values[key];
    });
    prisma.account.findUnique.mockResolvedValue({
      id: 3,
      userId: 7,
      status: 'active',
    });
    prisma.transaction.findUnique.mockResolvedValue(null);

    await expect(
      service.cashIn(
        3,
        { amount: 100, paymentMethod: 'GCASH' },
        'cash-in-production-local-url',
        { id: 7, email: 'member@example.com', role: 'member' },
      ),
    ).rejects.toMatchObject({
      response: {
        message:
          'FRONTEND_URL must be the public HTTPS frontend URL in production',
      },
    });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it('provisions an account and leaves payment methods unrestricted when omitted', async () => {
    configMock.get.mockImplementation((key: string) => {
      if (key === 'XENDIT_SECRET_KEY') return 'test-secret';
      if (key === 'FRONTEND_URL') return 'http://localhost:3001';
      return undefined;
    });
    prisma.account.findFirst.mockResolvedValue(null);
    prisma.account.create.mockResolvedValue({ id: 9 });
    prisma.account.findUnique.mockResolvedValue({
      id: 9,
      userId: 7,
      status: 'active',
    });
    prisma.transaction.findUnique.mockResolvedValue(null);
    prisma.transaction.create.mockResolvedValue({
      id: 23,
      referenceNo: 'CI-auto-provisioned',
      type: 'cash_in',
      amount: new Prisma.Decimal(100),
      paymentStatus: PaymentStatus.PENDING,
      paymentChannel: 'ALL',
      accountId: 9,
      idempotencyKey: 'cash-in-auto-create',
    });
    prisma.transaction.update.mockResolvedValue({
      id: 23,
      referenceNo: 'CI-auto-provisioned',
      type: 'cash_in',
      amount: new Prisma.Decimal(100),
      paymentStatus: PaymentStatus.PENDING,
      paymentChannel: 'ALL',
      accountId: 9,
      idempotencyKey: 'cash-in-auto-create',
      providerId: 'inv-23',
      checkoutUrl: 'https://checkout-staging.xendit.co/test',
    });
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'inv-23',
          invoice_url: 'https://checkout-staging.xendit.co/test',
        }),
        { status: 200 },
      ),
    );

    try {
      await service.cashIn(
        null,
        { amount: 100 },
        'cash-in-auto-create',
        { id: 7, email: 'member@example.com', role: 'member' },
      );
      expect(prisma.account.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: 7, status: 'active' }),
        }),
      );
      const request = fetch.mock.calls[0][1] as RequestInit;
      const body = JSON.parse(String(request.body)) as Record<string, unknown>;
      expect(body.external_id).toBe('CI-auto-provisioned');
      expect(body).not.toHaveProperty('payment_methods');
    } finally {
      fetch.mockRestore();
    }
  });

  it('syncs a paid invoice and credits the account only after Xendit confirms it', async () => {
    configMock.get.mockImplementation((key: string) =>
      key === 'XENDIT_SECRET_KEY' ? 'test-secret' : 'test-callback-token',
    );
    const ledger = {
      id: 31,
      type: 'cash_in',
      referenceNo: 'CI-31',
      accountId: 3,
      amount: new Prisma.Decimal(125),
      paymentStatus: PaymentStatus.PENDING,
      providerId: 'inv-31',
      checkoutUrl: 'https://checkout-staging.xendit.co/test',
    };
    prisma.transaction.findFirst.mockResolvedValue(ledger);
    prisma.transaction.findUniqueOrThrow.mockResolvedValue(ledger);
    prisma.account.findUniqueOrThrow.mockResolvedValue({
      id: 3,
      userId: 7,
    });
    prisma.transaction.update.mockResolvedValue({
      ...ledger,
      paymentStatus: PaymentStatus.COMPLETED,
    });
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'inv-31',
          external_id: 'CI-31',
          amount: 125,
          currency: 'PHP',
          status: 'PAID',
        }),
        { status: 200 },
      ),
    );

    try {
      await expect(
        service.syncCashIn('CI-31', {
          id: 7,
          email: 'member@example.com',
          role: 'member',
        }),
      ).resolves.toMatchObject({ paymentStatus: PaymentStatus.COMPLETED });
      expect(fetch.mock.calls[0][0]).toContain('/v2/invoices/inv-31');
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 3 },
        data: { balance: { increment: ledger.amount } },
      });
    } finally {
      fetch.mockRestore();
    }
  });

  it('rejects invalid webhook callback tokens with 401', async () => {
    await expect(
      service.handleWebhook(
        { event: 'invoice.paid', data: {} },
        'invalid-token',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('settles a pending cash-in from an invoice.paid webhook', async () => {
    const ledger = {
      id: 8,
      type: 'cash_in',
      accountId: 3,
      amount: new Prisma.Decimal(125),
      paymentStatus: PaymentStatus.PENDING,
      providerId: null,
    };
    prisma.transaction.findFirst.mockResolvedValue(ledger);
    prisma.transaction.findUniqueOrThrow.mockResolvedValue(ledger);
    prisma.account.findUniqueOrThrow.mockResolvedValue({
      id: 3,
      userId: 7,
    });

    await expect(
      service.handleWebhook(
        {
          event: 'invoice.paid',
          data: {
            reference_id: 'CI-CSU-125',
            amount: 125,
            currency: 'PHP',
            id: 'invoice-1',
          },
        } satisfies XenditWebhookDto,
        'test-callback-token',
      ),
    ).resolves.toEqual({ received: true, duplicate: false });

    expect(prisma.account.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { balance: { increment: ledger.amount } },
    });
    expect(prisma.transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 8 },
        data: expect.objectContaining({
          paymentStatus: PaymentStatus.COMPLETED,
          status: 'success',
        }),
      }),
    );
  });
});
