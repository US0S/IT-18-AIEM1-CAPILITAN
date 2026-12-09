import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CashInDto } from './dto/cash-in.dto';
import { CashOutDto } from './dto/cash-out.dto';
import { TransactionsQueryDto } from './dto/transactions-query.dto';
import { XenditWebhookDto } from './dto/xendit-webhook.dto';

type ProviderObject = Record<string, unknown>;
type PayoutDestination = {
  channelCode: string;
  accountHolderName: string;
  accountNumber: string;
};

class XenditApiError extends Error {
  constructor(readonly status: number) {
    super('Xendit rejected the request');
  }
}

@Injectable()
export class XenditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async cashIn(
    accountId: number,
    input: CashInDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    const key = this.requireIdempotencyKey(idempotencyKey);
    const existing = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (existing) {
      this.assertSameOperation(existing, 'cash_in', accountId, input.amount);
      if (
        existing.paymentChannel !== input.paymentMethod ||
        existing.paymentReturnUrl !== (input.successReturnUrl ?? null)
      ) {
        throw new ConflictException(
          'Idempotency-Key was already used with different payment options',
        );
      }
      if (existing.paymentStatus !== PaymentStatus.PENDING) {
        return this.toPaymentResponse(existing);
      }
      if (existing.checkoutUrl) return this.toPaymentResponse(existing);
    }

    let ledger = existing;
    if (!ledger) {
      try {
        ledger = await this.prisma.$transaction(async (tx) => {
          const account = await tx.account.findUnique({
            where: { id: accountId },
          });
          if (!account) throw new NotFoundException('Account not found');
          if (account.userId !== requester.id && requester.role !== 'admin') {
            throw new ForbiddenException(
              'You can only add funds to your own account',
            );
          }
          if (account.status !== 'active') {
            throw new BadRequestException('Account is not active');
          }

          const transaction = await tx.transaction.create({
            data: {
              type: 'cash_in',
              amount: new Prisma.Decimal(input.amount),
              status: 'pending',
              paymentStatus: PaymentStatus.PENDING,
              paymentChannel: input.paymentMethod,
              paymentReturnUrl: input.successReturnUrl,
              accountId,
              referenceNo: `CI-${randomUUID()}`,
              idempotencyKey: key,
            },
          });
          await this.appendAudit(
            tx,
            requester.id,
            'cash_in.initiated',
            'Transaction',
            transaction.id,
            {
              referenceNo: transaction.referenceNo!,
              amount: transaction.amount.toFixed(2),
            },
          );
          return transaction;
        });
      } catch (error) {
        if (!this.isCode(error, 'P2002')) throw error;
        ledger = await this.prisma.transaction.findUnique({
          where: { idempotencyKey: key },
        });
        if (!ledger) throw error;
        this.assertSameOperation(ledger, 'cash_in', accountId, input.amount);
        if (
          ledger.paymentChannel !== input.paymentMethod ||
          ledger.paymentReturnUrl !== (input.successReturnUrl ?? null)
        ) {
          throw new ConflictException(
            'Idempotency-Key was already used with different payment options',
          );
        }
        if (
          ledger.paymentStatus !== PaymentStatus.PENDING ||
          ledger.checkoutUrl
        ) {
          return this.toPaymentResponse(ledger);
        }
      }
    }

    const paymentRequest: ProviderObject = {
      reference_id: ledger.referenceNo!,
      type: 'PAY',
      country: 'PH',
      currency: 'PHP',
      request_amount: input.amount,
      capture_method: 'AUTOMATIC',
      channel_code: input.paymentMethod,
      channel_properties: {
        ...(input.successReturnUrl && {
          success_return_url: input.successReturnUrl,
        }),
      },
    };

    let providerResponse: ProviderObject;
    try {
      providerResponse = await this.request('/v3/payment_requests', {
        method: 'POST',
        headers: {
          'api-version': '2024-11-11',
          'Idempotency-key': key,
        },
        body: JSON.stringify(paymentRequest),
      });
    } catch (error) {
      await this.handleProviderFailure(ledger, error, false);
    }

    const checkoutUrl = this.extractCheckoutUrl(providerResponse!);
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.transaction.update({
        where: { id: ledger!.id },
        data: {
          providerId: this.stringValue(
            providerResponse!.payment_request_id ?? providerResponse!.id,
          ),
          checkoutUrl,
        },
      });
      await this.appendAudit(
        tx,
        requester.id,
        'cash_in.payment_request_created',
        'Transaction',
        saved.id,
        {
          referenceNo: saved.referenceNo!,
        },
      );
      return saved;
    });
    return this.toPaymentResponse(updated);
  }

  async cashOut(
    accountId: number,
    amount: number,
    input: CashOutDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    const key = this.requireIdempotencyKey(idempotencyKey);
    let ledger = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (ledger) {
      this.assertSameOperation(ledger, 'cash_out', accountId, amount);
      this.assertPayoutOptionsMatch(ledger, input);
      if (ledger.paymentStatus !== PaymentStatus.PENDING) {
        return this.toPaymentResponse(ledger);
      }
    } else {
      try {
        ledger = await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${accountId} FOR UPDATE`;
          const account = await tx.account.findUnique({
            where: { id: accountId },
          });
          if (!account) throw new NotFoundException('Account not found');
          if (account.userId !== requester.id && requester.role !== 'admin') {
            throw new ForbiddenException(
              'You can only withdraw from your own account',
            );
          }
          if (account.status !== 'active') {
            throw new BadRequestException('Account is not active');
          }
          const value = new Prisma.Decimal(amount);
          if (account.balance.lt(value)) {
            throw new BadRequestException('Insufficient account balance');
          }

          await tx.account.update({
            where: { id: accountId },
            data: { balance: { decrement: value } },
          });
          const transaction = await tx.transaction.create({
            data: {
              type: 'cash_out',
              amount: value,
              status: 'pending',
              paymentStatus: PaymentStatus.PENDING,
              accountId,
              referenceNo: `CO-${randomUUID()}`,
              idempotencyKey: key,
              payoutChannel: input.channelCode,
              payoutDetailsHash: this.payoutDetailsHash(input),
            },
          });
          await this.appendAudit(
            tx,
            requester.id,
            'cash_out.reserved',
            'Transaction',
            transaction.id,
            {
              referenceNo: transaction.referenceNo!,
              amount: transaction.amount.toFixed(2),
            },
          );
          return transaction;
        });
      } catch (error) {
        if (!this.isCode(error, 'P2002')) throw error;
        ledger = await this.prisma.transaction.findUnique({
          where: { idempotencyKey: key },
        });
        if (!ledger) throw error;
        this.assertSameOperation(ledger, 'cash_out', accountId, amount);
        this.assertPayoutOptionsMatch(ledger, input);
        if (ledger.paymentStatus !== PaymentStatus.PENDING) {
          return this.toPaymentResponse(ledger);
        }
      }
    }

    await this.submitPayout(ledger, {
      channelCode: input.channelCode,
      accountHolderName: input.accountHolderName,
      accountNumber: input.accountNumber,
    });
    const updated = await this.prisma.transaction.findUniqueOrThrow({
      where: { id: ledger.id },
    });
    return this.toPaymentResponse(updated);
  }

  async submitApprovedGroupWithdrawal(requestId: number) {
    const request = await this.prisma.withdrawalRequest.findUnique({
      where: { id: requestId },
    });
    if (!request || request.status !== 'approved') {
      throw new NotFoundException('Approved withdrawal request not found');
    }
    if (
      !request.payoutChannel ||
      !request.payoutAccountHolderName ||
      !request.payoutAccountNumber
    ) {
      throw new BadRequestException(
        'Withdrawal request has no payout destination',
      );
    }
    const ledger = await this.prisma.transaction.findFirst({
      where: { withdrawalRequestId: requestId, type: 'group_cash_out' },
    });
    if (!ledger)
      throw new NotFoundException('Withdrawal ledger entry not found');
    if (ledger.paymentStatus !== PaymentStatus.PENDING) {
      return this.toPaymentResponse(ledger);
    }

    await this.submitPayout(ledger, {
      channelCode: request.payoutChannel,
      accountHolderName: request.payoutAccountHolderName,
      accountNumber: request.payoutAccountNumber,
    });
    const updated = await this.prisma.transaction.findUniqueOrThrow({
      where: { id: ledger.id },
    });
    return this.toPaymentResponse(updated);
  }

  recordPaymentAudit(
    tx: Prisma.TransactionClient,
    userId: number,
    action: string,
    entityId: number,
    details: Prisma.InputJsonObject,
  ) {
    return this.appendAudit(
      tx,
      userId,
      action,
      'Transaction',
      entityId,
      details,
    );
  }

  async getBalance() {
    return this.request('/balance?account_type=CASH&currency=PHP', {
      method: 'GET',
    });
  }

  async getTransactions(query: TransactionsQueryDto) {
    const params = new URLSearchParams({ limit: String(query.limit) });
    return this.request(`/transactions?${params.toString()}`, {
      method: 'GET',
    });
  }

  async handleWebhook(
    input: XenditWebhookDto,
    callbackToken: string | undefined,
  ) {
    this.verifyWebhookToken(callbackToken);
    const referenceNo = this.stringValue(
      input.data.reference_id ??
        input.data.reference_no ??
        input.data.external_id,
    );
    if (!referenceNo)
      throw new BadRequestException('Webhook reference is required');

    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.transaction.findFirst({
        where: { referenceNo },
      });
      if (!initial)
        throw new NotFoundException('Transaction reference not found');
      await tx.$queryRaw`SELECT "id" FROM "transactions" WHERE "id" = ${initial.id} FOR UPDATE`;
      const ledger = await tx.transaction.findUniqueOrThrow({
        where: { id: initial.id },
      });

      if (input.event === 'payment.capture') {
        if (ledger.type !== 'cash_in')
          return { received: true, duplicate: true };
        this.assertWebhookAmount(input.data, ledger.amount);
        if (ledger.paymentStatus !== PaymentStatus.PENDING) {
          return { received: true, duplicate: true };
        }
        if (!ledger.accountId)
          throw new BadRequestException('Cash-in has no account');
        await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${ledger.accountId} FOR UPDATE`;
        const account = await tx.account.findUniqueOrThrow({
          where: { id: ledger.accountId },
        });
        await tx.account.update({
          where: { id: account.id },
          data: { balance: { increment: ledger.amount } },
        });
        await tx.transaction.update({
          where: { id: ledger.id },
          data: {
            paymentStatus: PaymentStatus.COMPLETED,
            status: 'success',
            providerId:
              this.stringValue(input.data.payment_id ?? input.data.id) ??
              ledger.providerId,
          },
        });
        await this.appendAudit(
          tx,
          account.userId,
          'cash_in.completed',
          'Transaction',
          ledger.id,
          {
            referenceNo,
            event: input.event,
          },
        );
        return { received: true, duplicate: false };
      }

      const payoutSucceeded = [
        'payout.succeeded',
        'v3_payout.succeeded',
      ].includes(input.event);
      const payoutFailed = [
        'payout.failed',
        'v3_payout.failed',
        'v3_payout.rejected',
      ].includes(input.event);
      const payoutReversed = ['payout.reversed', 'v3_payout.reversed'].includes(
        input.event,
      );
      if (!payoutSucceeded && !payoutFailed && !payoutReversed) {
        return { received: true, ignored: true };
      }
      if (!['cash_out', 'group_cash_out'].includes(ledger.type)) {
        return { received: true, ignored: true };
      }
      this.assertWebhookAmount(input.data, ledger.amount, true);

      if (payoutSucceeded) {
        if (ledger.paymentStatus !== PaymentStatus.PENDING) {
          return { received: true, duplicate: true };
        }
        const actorId = await this.getLedgerActor(tx, ledger);
        await tx.transaction.update({
          where: { id: ledger.id },
          data: {
            paymentStatus: PaymentStatus.COMPLETED,
            status: 'success',
            providerId:
              this.stringValue(input.data.payout_id ?? input.data.id) ??
              ledger.providerId,
          },
        });
        await this.appendAudit(
          tx,
          actorId,
          'cash_out.completed',
          'Transaction',
          ledger.id,
          {
            referenceNo,
            event: input.event,
          },
        );
        return { received: true, duplicate: false };
      }

      if (
        ledger.paymentStatus === PaymentStatus.FAILED ||
        ledger.paymentStatus === PaymentStatus.REVERSED
      ) {
        return { received: true, duplicate: true };
      }
      const actorId = await this.refundLedger(tx, ledger);
      const nextStatus = payoutReversed
        ? PaymentStatus.REVERSED
        : PaymentStatus.FAILED;
      await tx.transaction.update({
        where: { id: ledger.id },
        data: {
          paymentStatus: nextStatus,
          status: 'failed',
          providerId:
            this.stringValue(input.data.payout_id ?? input.data.id) ??
            ledger.providerId,
        },
      });
      await this.appendAudit(
        tx,
        actorId,
        payoutReversed ? 'cash_out.reversed' : 'cash_out.failed',
        'Transaction',
        ledger.id,
        { referenceNo, event: input.event },
      );
      return { received: true, duplicate: false };
    });
  }

  private async submitPayout(
    ledger: Prisma.TransactionGetPayload<object>,
    destination: PayoutDestination,
  ) {
    if (!ledger.idempotencyKey || !ledger.referenceNo) {
      throw new BadRequestException(
        'Payout ledger entry is missing idempotency data',
      );
    }
    let response: ProviderObject;
    try {
      response = await this.request('/v2/payouts', {
        method: 'POST',
        headers: { 'Idempotency-key': ledger.idempotencyKey },
        body: JSON.stringify({
          reference_id: ledger.referenceNo,
          currency: 'PHP',
          channel_code: destination.channelCode,
          amount: ledger.amount.toNumber(),
          type: 'DIRECT_DISBURSEMENT',
          channel_properties: {
            account_holder_name: destination.accountHolderName,
            account_number: destination.accountNumber,
          },
        }),
      });
    } catch (error) {
      await this.handleProviderFailure(ledger, error, true);
    }

    const providerId = this.stringValue(response!.id ?? response!.payout_id);
    await this.prisma.$transaction(async (tx) => {
      await tx.transaction.update({
        where: { id: ledger.id },
        data: { providerId },
      });
      const actorId = await this.getLedgerActor(tx, ledger);
      await this.appendAudit(
        tx,
        actorId,
        'cash_out.payout_submitted',
        'Transaction',
        ledger.id,
        {
          referenceNo: ledger.referenceNo!,
          providerId: providerId ?? 'unassigned',
        },
      );
    });
  }

  private async request(
    path: string,
    init: RequestInit,
  ): Promise<ProviderObject> {
    const secret = this.config.get<string>('XENDIT_SECRET_KEY');
    if (!secret)
      throw new ServiceUnavailableException('Xendit is not configured');

    const apiUrl =
      this.config.get<string>('XENDIT_API_URL') ?? 'https://api.xendit.co';
    let response: Response;
    try {
      response = await fetch(`${apiUrl.replace(/\/+$/, '')}${path}`, {
        ...init,
        headers: {
          Authorization: `Basic ${Buffer.from(`${secret}:`).toString('base64')}`,
          'Content-Type': 'application/json',
          ...init.headers,
        },
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Xendit request failed; retry with the same idempotency key',
      );
    }

    if (!response.ok) throw new XenditApiError(response.status);
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException('Xendit returned invalid JSON');
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new BadGatewayException('Xendit returned an invalid response');
    }
    return body as ProviderObject;
  }

  private async handleProviderFailure(
    ledger: Prisma.TransactionGetPayload<object>,
    error: unknown,
    refundOnPermanentFailure: boolean,
  ): Promise<never> {
    if (error instanceof XenditApiError) {
      if (error.status === 429) {
        throw new HttpException(
          'Xendit rate limit reached; retry with the same idempotency key',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (error.status === 409) {
        throw new ConflictException(
          'Xendit detected a conflicting idempotency request',
        );
      }
      if (error.status >= 500) {
        throw new ServiceUnavailableException(
          'Xendit is temporarily unavailable; retry with the same idempotency key',
        );
      }
      if (refundOnPermanentFailure) await this.failAndRefund(ledger.id);
      else await this.markCashInFailed(ledger.id);
      throw new BadGatewayException('Xendit rejected the payment request');
    }
    if (error instanceof ServiceUnavailableException) throw error;
    if (error instanceof BadGatewayException) throw error;
    throw new ServiceUnavailableException(
      'Xendit request failed; retry with the same idempotency key',
    );
  }

  private async failAndRefund(transactionId: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "transactions" WHERE "id" = ${transactionId} FOR UPDATE`;
      const ledger = await tx.transaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      if (ledger.paymentStatus !== PaymentStatus.PENDING) return;
      const actorId = await this.refundLedger(tx, ledger);
      await tx.transaction.update({
        where: { id: ledger.id },
        data: {
          paymentStatus: PaymentStatus.FAILED,
          status: 'failed',
        },
      });
      await this.appendAudit(
        tx,
        actorId,
        'cash_out.rejected',
        'Transaction',
        ledger.id,
        {
          referenceNo: ledger.referenceNo!,
        },
      );
    });
  }

  private async markCashInFailed(transactionId: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "transactions" WHERE "id" = ${transactionId} FOR UPDATE`;
      const ledger = await tx.transaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      if (ledger.paymentStatus !== PaymentStatus.PENDING) return;
      await tx.transaction.update({
        where: { id: transactionId },
        data: {
          paymentStatus: PaymentStatus.FAILED,
          status: 'failed',
        },
      });
      if (ledger.accountId) {
        const account = await tx.account.findUniqueOrThrow({
          where: { id: ledger.accountId },
        });
        await this.appendAudit(
          tx,
          account.userId,
          'cash_in.rejected',
          'Transaction',
          ledger.id,
          {
            referenceNo: ledger.referenceNo!,
          },
        );
      }
    });
  }

  private async refundLedger(
    tx: Prisma.TransactionClient,
    ledger: Prisma.TransactionGetPayload<object>,
  ) {
    if (ledger.accountId) {
      await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${ledger.accountId} FOR UPDATE`;
      const account = await tx.account.findUniqueOrThrow({
        where: { id: ledger.accountId },
      });
      await tx.account.update({
        where: { id: account.id },
        data: { balance: { increment: ledger.amount } },
      });
      return account.userId;
    }
    if (ledger.groupId) {
      await tx.$queryRaw`SELECT "id" FROM "group_wallets" WHERE "id" = ${ledger.groupId} FOR UPDATE`;
      const wallet = await tx.groupWallet.findUniqueOrThrow({
        where: { id: ledger.groupId },
      });
      await tx.groupWallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: ledger.amount } },
      });
      return wallet.ownerId;
    }
    throw new BadRequestException('Payout ledger entry has no source wallet');
  }

  private async getLedgerActor(
    tx: Prisma.TransactionClient,
    ledger: Prisma.TransactionGetPayload<object>,
  ) {
    if (ledger.accountId) {
      const account = await tx.account.findUniqueOrThrow({
        where: { id: ledger.accountId },
        select: { userId: true },
      });
      return account.userId;
    }
    if (ledger.groupId) {
      const wallet = await tx.groupWallet.findUniqueOrThrow({
        where: { id: ledger.groupId },
        select: { ownerId: true },
      });
      return wallet.ownerId;
    }
    throw new BadRequestException('Payment ledger entry has no owner');
  }

  private async appendAudit(
    tx: Prisma.TransactionClient,
    userId: number,
    action: string,
    entityType: string,
    entityId: number,
    details: Prisma.InputJsonObject,
  ) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(7281, 1)`;
    const previous = await tx.auditLog.findFirst({
      where: { hash: { not: null } },
      orderBy: { id: 'desc' },
      select: { hash: true },
    });
    const previousHash = previous?.hash ?? null;
    const canonical = JSON.stringify({
      userId,
      action,
      entityType,
      entityId,
      details,
      previousHash,
    });
    const hash = createHash('sha256').update(canonical).digest('hex');
    await tx.auditLog.create({
      data: {
        userId,
        action,
        entityType,
        entityId,
        previousHash,
        hash,
        details,
      },
    });
  }

  private verifyWebhookToken(token: string | undefined) {
    const expected = this.config.get<string>('XENDIT_WEBHOOK_TOKEN');
    if (!expected) {
      throw new ServiceUnavailableException(
        'Xendit webhook token is not configured',
      );
    }
    if (!token) throw new ForbiddenException('Invalid Xendit callback token');
    const providedBuffer = Buffer.from(token);
    const expectedBuffer = Buffer.from(expected);
    if (
      providedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      throw new ForbiddenException('Invalid Xendit callback token');
    }
  }

  private assertWebhookAmount(
    data: ProviderObject,
    expected: Prisma.Decimal,
    payout = false,
  ) {
    const currency = data.currency ?? data.source_currency;
    if (typeof currency === 'string' && currency !== 'PHP') {
      throw new BadRequestException('Webhook currency does not match');
    }
    const usesMinorUnits = payout && data.source_amount !== undefined;
    const amount = payout
      ? (data.source_amount ?? data.amount)
      : (data.capture_amount ?? data.amount ?? data.request_amount);
    if (amount === undefined) return;
    const expectedAmount = usesMinorUnits ? expected.mul(100) : expected;
    if (
      (typeof amount !== 'number' && typeof amount !== 'string') ||
      !/^\d+(\.\d{1,2})?$/.test(String(amount)) ||
      !new Prisma.Decimal(String(amount)).equals(expectedAmount)
    ) {
      throw new BadRequestException('Webhook amount does not match');
    }
  }

  private assertSameOperation(
    existing: Prisma.TransactionGetPayload<object>,
    type: string,
    accountId: number,
    amount: number,
  ) {
    if (
      existing.type !== type ||
      existing.accountId !== accountId ||
      !existing.amount.equals(new Prisma.Decimal(amount))
    ) {
      throw new ConflictException(
        'Idempotency-Key was already used for a different payment',
      );
    }
  }

  private assertPayoutOptionsMatch(
    existing: Prisma.TransactionGetPayload<object>,
    input: CashOutDto,
  ) {
    if (existing.payoutDetailsHash !== this.payoutDetailsHash(input)) {
      throw new ConflictException(
        'Idempotency-Key was already used with different payout details',
      );
    }
  }

  private payoutDetailsHash(input: PayoutDestination) {
    const secret = this.config.get<string>('PAYOUT_IDEMPOTENCY_HMAC_KEY');
    if (!secret) {
      throw new ServiceUnavailableException(
        'Payout idempotency fingerprint is not configured',
      );
    }
    return createHmac('sha256', secret)
      .update(
        `${input.channelCode}\0${input.accountHolderName.trim()}\0${input.accountNumber}`,
      )
      .digest('hex');
  }

  private requireIdempotencyKey(key: string | undefined) {
    if (!key || key.length < 8 || key.length > 100) {
      throw new BadRequestException(
        'Idempotency-Key must be between 8 and 100 characters',
      );
    }
    return key;
  }

  private toPaymentResponse(ledger: Prisma.TransactionGetPayload<object>) {
    return {
      transactionId: ledger.id,
      referenceNo: ledger.referenceNo,
      paymentStatus: ledger.paymentStatus,
      paymentAction: ledger.checkoutUrl
        ? { type: 'REDIRECT', url: ledger.checkoutUrl }
        : null,
    };
  }

  private extractCheckoutUrl(response: ProviderObject) {
    const direct = this.stringValue(
      response.checkout_url ?? response.payment_url ?? response.redirect_url,
    );
    if (direct && this.isHttpUrl(direct)) return direct;
    if (Array.isArray(response.actions)) {
      for (const action of response.actions) {
        if (
          typeof action === 'object' &&
          action !== null &&
          !Array.isArray(action)
        ) {
          const actionObject = action as ProviderObject;
          const url = this.stringValue(actionObject.value ?? actionObject.url);
          if (
            url &&
            this.isHttpUrl(url) &&
            (actionObject.descriptor === 'WEB_URL' ||
              actionObject.type === 'REDIRECT_CUSTOMER')
          ) {
            return url;
          }
        }
      }
    }
    return null;
  }

  private isHttpUrl(value: string) {
    return /^https?:\/\//i.test(value);
  }

  private stringValue(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  private isCode(error: unknown, code: string) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === code
    );
  }
}
