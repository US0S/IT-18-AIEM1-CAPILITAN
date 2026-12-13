import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { PaymentStatus, Prisma } from '../generated/prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CashInDto } from './dto/cash-in.dto';
import { CashOutDto } from './dto/cash-out.dto';
import { TransactionsQueryDto } from './dto/transactions-query.dto';
import { XenditWebhookDto } from './dto/xendit-webhook.dto';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { XENDIT_INVOICE_DEFAULTS } from './xendit.config';
import { OtpPolicyService } from '../auth/otp-policy.service';
import {
  AccountWithdrawalDto,
  ConfirmAccountWithdrawalDto,
} from './dto/account-withdrawal.dto';

type ProviderObject = Record<string, unknown>;
type PayoutDestination = {
  channelCode: string;
  accountHolderName: string;
  accountNumber: string;
};

class XenditApiError extends HttpException {
  constructor(readonly upstreamStatus: number) {
    const responseStatus =
      upstreamStatus === 429
        ? HttpStatus.TOO_MANY_REQUESTS
        : upstreamStatus >= 500
          ? HttpStatus.SERVICE_UNAVAILABLE
          : HttpStatus.BAD_GATEWAY;
    super(
      {
        statusCode: responseStatus,
        message:
          responseStatus === HttpStatus.TOO_MANY_REQUESTS
            ? 'Xendit rate limit reached'
            : responseStatus === HttpStatus.SERVICE_UNAVAILABLE
              ? 'Xendit is temporarily unavailable'
              : 'Xendit rejected the request',
      },
      responseStatus,
    );
  }
}

@Injectable()
export class XenditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly otpPolicy?: OtpPolicyService,
  ) {}

  async deposit(
    accountId: number | null,
    input: CashInDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    return this.cashIn(accountId, input, idempotencyKey, requester);
  }

  async requestAccountWithdrawalOtp(
    accountId: number | null,
    input: AccountWithdrawalDto,
    requester: AuthenticatedUser,
  ) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot initiate account withdrawals');
    }
    const resolvedAccountId = await this.resolvePersonalAccountId(accountId, requester.id);
    const account = await this.prisma.account.findUnique({
      where: { id: resolvedAccountId },
      select: { id: true, userId: true, status: true, balance: true },
    });
    if (!account || account.userId !== requester.id) {
      throw new ForbiddenException('You can only withdraw from your own account');
    }
    if (account.status !== 'active') throw new BadRequestException('Account is not active');
    const value = new Prisma.Decimal(input.amount);
    if (account.balance.lt(value)) throw new BadRequestException('Insufficient account balance');

    const otp = this.otpPolicy?.generateSixDigitOtp()
      ?? String(Math.floor(100000 + Math.random() * 900000));
    const payload = `${resolvedAccountId}:${input.amount}:${input.destinationType ?? 'EXTERNAL'}:${input.channel ?? ''}:${input.accountHolderName?.trim() ?? ''}:${input.accountNumber?.trim() ?? ''}:${input.recipientIdentifier?.trim().toLowerCase() ?? ''}:${input.note?.trim() ?? ''}`;
    const otpHash = this.otpPolicy?.hashOtp(requester.id, 'ACCOUNT_WITHDRAWAL', otp, payload)
      ?? createHash('sha256').update(`${requester.id}:ACCOUNT_WITHDRAWAL:${payload}:${otp}`).digest('hex');
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await this.prisma.emailVerification.deleteMany({
      where: { userId: requester.id, consumedAt: null },
    });
    await this.prisma.emailVerification.create({
      data: {
        userId: requester.id,
        email: requester.email,
        otpHash,
        purpose: 'ACCOUNT_WITHDRAWAL',
        attempts: 0,
        expiresAt,
      },
    });
    await this.appendAudit(
      this.prisma,
      requester.id,
      'ACCOUNT_WITHDRAWAL',
      'Transaction',
      resolvedAccountId,
      this.otpPolicy?.getRiskPolicy('ACCOUNT_WITHDRAWAL', input.amount)
        ?? { otpRequired: true, reason: 'OTP required because funds are being withdrawn outside NexusBank.' },
    );
    return {
      message: 'A 6-digit withdrawal verification code was requested.',
      expiresAt,
      ...((this.config?.get('NODE_ENV') !== 'production' ||
        this.config?.get('DEMO_MODE') !== 'false')
        ? { devOtp: otp }
        : {}),
    };
  }

  async confirmAccountWithdrawal(
    accountId: number | null,
    input: ConfirmAccountWithdrawalDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot initiate account withdrawals');
    }
    const resolvedAccountId = await this.resolvePersonalAccountId(accountId, requester.id);
    const payload = `${resolvedAccountId}:${input.amount}:${input.destinationType ?? 'EXTERNAL'}:${input.channel ?? ''}:${input.accountHolderName?.trim() ?? ''}:${input.accountNumber?.trim() ?? ''}:${input.recipientIdentifier?.trim().toLowerCase() ?? ''}:${input.note?.trim() ?? ''}`;
    const otpHash = this.otpPolicy?.hashOtp(requester.id, 'ACCOUNT_WITHDRAWAL', input.otp, payload)
      ?? createHash('sha256').update(`${requester.id}:ACCOUNT_WITHDRAWAL:${payload}:${input.otp}`).digest('hex');

    if (input.destinationType === 'NEXUS_ACCOUNT') {
      if (!input.recipientIdentifier?.trim()) {
        throw new BadRequestException('recipientIdentifier is required for NexusBank account transfers');
      }
      return this.confirmNexusAccountTransfer(
        resolvedAccountId,
        input,
        otpHash,
        requester,
      );
    }

    if (!input.channel) {
      throw new BadRequestException('channel is required for external withdrawals');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${resolvedAccountId} FOR UPDATE`;
      const account = await tx.account.findUnique({
        where: { id: resolvedAccountId },
        select: { id: true, userId: true, status: true, balance: true },
      });
      if (!account || account.userId !== requester.id) {
        throw new ForbiddenException('You can only withdraw from your own account');
      }
      if (account.status !== 'active') throw new BadRequestException('Account is not active');
      if (account.balance.lt(new Prisma.Decimal(input.amount))) {
        throw new BadRequestException('Insufficient account balance');
      }
      const record = await tx.emailVerification.findFirst({
        where: {
          userId: requester.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
          otpHash,
        },
        orderBy: { id: 'desc' },
      });
      if (!record) throw new UnauthorizedException('Invalid or expired withdrawal OTP');
      await tx.emailVerification.update({
        where: { id: record.id },
        data: { consumedAt: new Date(), verifiedAt: new Date() },
      });
    });

    const externalInput = {
      amount: input.amount,
      channelCode: input.channel as 'PH_GCASH' | 'PH_PAYMAYA' | 'PH_BDO' | 'PH_BPI',
      accountHolderName: input.accountHolderName,
      accountNumber: input.accountNumber,
    };
    return this.cashOut(
      resolvedAccountId,
      input.amount,
      externalInput,
      idempotencyKey,
      requester,
    );
  }

  private async confirmNexusAccountTransfer(
    senderAccountId: number,
    input: ConfirmAccountWithdrawalDto,
    otpHash: string,
    requester: AuthenticatedUser,
  ) {
    const identifier = input.recipientIdentifier!.trim();
    let recipientAccount: any = await this.prisma.account.findFirst({
      where: {
        accountNumber: { equals: identifier, mode: 'insensitive' },
        status: { equals: 'active', mode: 'insensitive' },
      },
      include: { user: { select: { id: true, fullName: true, firstName: true, lastName: true, nickname: true, email: true, isActive: true } } },
    });
    if (!recipientAccount) {
      const recipientUser = await this.prisma.user.findUnique({
        where: { email: identifier.toLowerCase() },
        select: {
          id: true, fullName: true, firstName: true, lastName: true,
          nickname: true, email: true, isActive: true,
          accounts: { where: { status: { equals: 'active', mode: 'insensitive' } }, take: 1 },
        },
      });
      if (recipientUser?.isActive && recipientUser.accounts[0]) {
        recipientAccount = {
          ...recipientUser.accounts[0],
          user: recipientUser,
        } as unknown;
      }
    }
    if (!recipientAccount?.user || !recipientAccount.user.isActive ||
      recipientAccount.status.toLowerCase() !== 'active') {
      throw new NotFoundException('NexusBank account not found');
    }
    if (recipientAccount.user.id === requester.id) {
      throw new BadRequestException('You cannot transfer funds to your own personal account.');
    }
    if (recipientAccount.id === senderAccountId) {
      throw new BadRequestException('You cannot transfer funds to your own personal account.');
    }

    const senderName = requester.email;
    const recipientName = recipientAccount.user.nickname ||
      [recipientAccount.user.firstName, recipientAccount.user.lastName].filter(Boolean).join(' ') ||
      recipientAccount.user.fullName;
    const amount = new Prisma.Decimal(input.amount);
    const senderReference = `WDR-${randomUUID()}`;
    const recipientReference = `DEP-${randomUUID()}`;

    return this.prisma.$transaction(async (tx) => {
      const ids = [senderAccountId, recipientAccount!.id].sort((a, b) => a - b);
      await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${ids[0]} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${ids[1]} FOR UPDATE`;

      const record = await tx.emailVerification.findFirst({
        where: {
          userId: requester.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
          otpHash,
        },
        orderBy: { id: 'desc' },
      });
      if (!record) throw new UnauthorizedException('Invalid or expired withdrawal OTP');
      await tx.emailVerification.update({
        where: { id: record.id },
        data: { consumedAt: new Date(), verifiedAt: new Date() },
      });

      const sender = await tx.account.findUnique({ where: { id: senderAccountId } });
      const recipient = await tx.account.findUnique({ where: { id: recipientAccount!.id } });
      if (!sender || sender.userId !== requester.id) {
        throw new ForbiddenException('You can only withdraw from your own account');
      }
      if (!recipient || recipient.status.toLowerCase() !== 'active') {
        throw new NotFoundException('Recipient NexusBank account not found');
      }
      if (sender.balance.lt(amount)) throw new BadRequestException('Insufficient account balance');

      await tx.account.update({
        where: { id: sender.id },
        data: { balance: { decrement: amount } },
      });
      await tx.account.update({
        where: { id: recipient.id },
        data: { balance: { increment: amount } },
      });
      await tx.transaction.create({
        data: {
          type: 'WITHDRAWAL',
          amount,
          status: 'success',
          paymentStatus: PaymentStatus.COMPLETED,
          accountId: sender.id,
          referenceNo: senderReference,
          statusNote: input.note?.trim() ||
            `Transfer to ${recipientName} (${recipient.accountNumber})`,
        },
      });
      await tx.transaction.create({
        data: {
          type: 'DEPOSIT',
          amount,
          status: 'success',
          paymentStatus: PaymentStatus.COMPLETED,
          accountId: recipient.id,
          referenceNo: recipientReference,
          statusNote: `Transfer from ${senderName}`,
        },
      });
      await this.appendAudit(
        tx,
        requester.id,
        'PEER_ACCOUNT_TRANSFER',
        'Transaction',
        sender.id,
        {
          recipientUserId: recipient.userId,
          recipientAccountNumber: recipient.accountNumber,
          amount: amount.toFixed(2),
          senderReference,
          recipientReference,
        },
      );
      return {
        paymentStatus: 'COMPLETED',
        referenceNo: senderReference,
        amount: amount.toFixed(2),
        destinationType: 'NEXUS_ACCOUNT',
        recipientName,
        recipientAccountNumber: recipient.accountNumber,
      };
    });
  }

  async cashIn(
    accountId: number | null,
    input: CashInDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot initiate payments');
    }
    accountId = await this.resolvePersonalAccountId(accountId, requester.id);
    const paymentMethod = input.paymentMethod ?? 'ALL';
    const key = this.requireIdempotencyKey(idempotencyKey);
    const existing = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (existing) {
      this.assertSameOperation(existing, ['cash_in', 'CASH_IN', 'deposit', 'DEPOSIT'], accountId, input.amount);
      if (existing.paymentChannel !== paymentMethod) {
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
          const referenceNo = `DEP-${randomUUID()}`;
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
              type: 'deposit',
              amount: new Prisma.Decimal(input.amount),
              status: 'pending',
              paymentStatus: PaymentStatus.PENDING,
              paymentChannel: paymentMethod,
              paymentReturnUrl: this.invoiceReturnUrl('success', referenceNo),
              accountId,
              referenceNo,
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
        this.assertSameOperation(ledger, ['cash_in', 'CASH_IN', 'deposit', 'DEPOSIT'], accountId, input.amount);
        if (ledger.paymentChannel !== paymentMethod) {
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

    const paymentRequest: ProviderObject = this.createInvoicePayload(
      ledger.referenceNo!,
      input.amount,
      requester.email,
      paymentMethod,
    );

    let providerResponse: ProviderObject;
    try {
      providerResponse = await this.request('/v2/invoices', {
        method: 'POST',
        headers: {
          'Idempotency-key': key,
        },
        body: JSON.stringify(paymentRequest),
      });
    } catch (error) {
      await this.handleProviderFailure(ledger, error, false);
    }

    const checkoutUrl = this.stringValue(providerResponse!.invoice_url);
    const invoiceId = this.stringValue(providerResponse!.id);
    if (!checkoutUrl || !this.isHttpsUrl(checkoutUrl) || !invoiceId) {
      await this.markCashInFailed(
        ledger.id,
        'Xendit did not return a valid invoice ID and checkout URL.',
      );
      throw new BadGatewayException(
        'Xendit did not return a valid invoice ID and checkout URL',
      );
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.transaction.update({
        where: { id: ledger!.id },
        data: {
          providerId: invoiceId,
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

  async syncCashIn(referenceNo: string, requester: AuthenticatedUser) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot sync personal payments');
    }

    const ledger = await this.prisma.transaction.findFirst({
      where: {
        referenceNo,
        type: { in: ['cash_in', 'deposit', 'CASH_IN', 'DEPOSIT'] },
        account: { userId: requester.id },
      },
    });
    if (!ledger) throw new NotFoundException('Cash-in transaction not found');
    if (ledger.paymentStatus !== PaymentStatus.PENDING) {
      return this.toPaymentResponse(ledger);
    }
    if (!ledger.providerId) {
      throw new ConflictException('The Xendit invoice is not ready to sync');
    }

    const invoice = await this.request(
      `/v2/invoices/${encodeURIComponent(ledger.providerId)}`,
      { method: 'GET' },
    );
    this.assertInvoiceMatches(invoice, ledger);
    const invoiceStatus = this.stringValue(invoice.status)?.toUpperCase();

    if (invoiceStatus === 'PAID' || invoiceStatus === 'SETTLED') {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "transactions" WHERE "id" = ${ledger.id} FOR UPDATE`;
        const current = await tx.transaction.findUniqueOrThrow({
          where: { id: ledger.id },
        });
        if (current.paymentStatus !== PaymentStatus.PENDING) return current;
        if (!current.accountId) {
          throw new BadRequestException('Cash-in has no personal account');
        }
        await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${current.accountId} FOR UPDATE`;
        const account = await tx.account.findUniqueOrThrow({
          where: { id: current.accountId },
        });
        await tx.account.update({
          where: { id: account.id },
          data: { balance: { increment: current.amount } },
        });
        const settled = await tx.transaction.update({
          where: { id: current.id },
          data: {
            paymentStatus: PaymentStatus.COMPLETED,
            status: 'success',
            statusNote: null,
            providerId: this.stringValue(invoice.id) ?? current.providerId,
          },
        });
        await this.appendAudit(
          tx,
          account.userId,
          'ACCOUNT_DEPOSIT_COMPLETED',
          'Transaction',
          current.id,
          { referenceNo, source: 'xendit_invoice_sync', status: invoiceStatus },
        );
        return settled;
      });
      return this.toPaymentResponse(updated);
    }

    if (invoiceStatus === 'EXPIRED' || invoiceStatus === 'FAILED') {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "transactions" WHERE "id" = ${ledger.id} FOR UPDATE`;
        const current = await tx.transaction.findUniqueOrThrow({
          where: { id: ledger.id },
        });
        if (current.paymentStatus !== PaymentStatus.PENDING) return current;
        const failed = await tx.transaction.update({
          where: { id: current.id },
          data: {
            paymentStatus: PaymentStatus.FAILED,
            status: 'failed',
            statusNote: `Xendit invoice status: ${invoiceStatus}.`,
          },
        });
        const account = current.accountId
          ? await tx.account.findUniqueOrThrow({
              where: { id: current.accountId },
              select: { userId: true },
            })
          : null;
        if (account) {
          await this.appendAudit(
            tx,
            account.userId,
            'cash_in.failed',
            'Transaction',
            current.id,
            { referenceNo, source: 'xendit_invoice_sync', status: invoiceStatus },
          );
        }
        return failed;
      });
      return this.toPaymentResponse(updated);
    }

    return { ...this.toPaymentResponse(ledger), status: invoiceStatus ?? 'PENDING' };
  }

  async cashOut(
    accountId: number,
    amount: number,
    input: CashOutDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot initiate payments');
    }
    const key = this.requireIdempotencyKey(idempotencyKey);
    const profile = await this.prisma.user.findUnique({
      where: { id: requester.id },
      select: {
        fullName: true,
        firstName: true,
        lastName: true,
        nickname: true,
        contactNumber: true,
      },
    });
    const destination: PayoutDestination = {
      channelCode: input.channelCode,
      accountHolderName:
        input.accountHolderName?.trim() ||
        profile?.nickname ||
        [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') ||
        profile?.fullName ||
        'NexusBank User',
      accountNumber:
        input.accountNumber?.trim() || profile?.contactNumber || '09171234567',
    };
    let ledger = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (ledger) {
      this.assertSameOperation(ledger, ['cash_out', 'CASH_OUT', 'account_withdrawal', 'ACCOUNT_WITHDRAWAL'], accountId, amount);
      this.assertPayoutOptionsMatch(ledger, destination);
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
              type: 'account_withdrawal',
              amount: value,
              status: 'pending',
              paymentStatus: PaymentStatus.PENDING,
              accountId,
              referenceNo: `WDR-${randomUUID()}`,
              idempotencyKey: key,
              payoutChannel: destination.channelCode,
              payoutDetailsHash: this.payoutDetailsHash(destination),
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
        this.assertSameOperation(ledger, ['cash_out', 'CASH_OUT', 'account_withdrawal', 'ACCOUNT_WITHDRAWAL'], accountId, amount);
        this.assertPayoutOptionsMatch(ledger, destination);
        if (ledger.paymentStatus !== PaymentStatus.PENDING) {
          return this.toPaymentResponse(ledger);
        }
      }
    }

    const payout = await this.submitPayout(ledger, {
      ...destination,
    });
    await this.reconcileCashOutStatus(
      ledger.id,
      requester.id,
      this.stringValue(payout.status),
      this.isSandboxAutoSettleEnabled(),
      'cash_out_submission',
    );
    const updated = await this.prisma.transaction.findUniqueOrThrow({
      where: { id: ledger.id },
    });
    return this.toPaymentResponse(updated);
  }

  async reconcileCashOuts(requester: AuthenticatedUser) {
    if (requester.role.toLowerCase() === 'admin') {
      throw new ForbiddenException('Administrators cannot reconcile personal payouts');
    }

    const accounts = await this.prisma.account.findMany({
      where: { userId: requester.id },
      select: { id: true },
    });
    const accountIds = accounts.map((account) => account.id);
    if (!accountIds.length) {
      return {
        reconciled: 0,
        pending: 0,
        sandboxAutoSettle: this.isSandboxAutoSettleEnabled(),
      };
    }

    const pending = await this.prisma.transaction.findMany({
      where: {
        accountId: { in: accountIds },
        type: 'cash_out',
        paymentStatus: PaymentStatus.PENDING,
      },
      select: { id: true, providerId: true },
    });
    let reconciled = 0;
    for (const transaction of pending) {
      if (!transaction.providerId) continue;
      const payout = await this.request(
        `/v2/payouts/${encodeURIComponent(transaction.providerId)}`,
        { method: 'GET' },
      );
      if (
        await this.reconcileCashOutStatus(
          transaction.id,
          requester.id,
          this.stringValue(payout.status),
          this.isSandboxAutoSettleEnabled(),
          'cash_out_reconciliation',
        )
      ) {
        reconciled += 1;
      }
    }

    const stillPending = await this.prisma.transaction.count({
      where: {
        accountId: { in: accountIds },
        type: 'cash_out',
        paymentStatus: PaymentStatus.PENDING,
      },
    });
    return {
      reconciled,
      pending: stillPending,
      sandboxAutoSettle: this.isSandboxAutoSettleEnabled(),
    };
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

      if (['payment.capture', 'invoice.paid'].includes(input.event)) {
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
            statusNote: null,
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
            statusNote: null,
            providerId:
              this.stringValue(input.data.payout_id ?? input.data.id) ??
              ledger.providerId,
          },
        });
        await this.appendAudit(
          tx,
          actorId,
          'ACCOUNT_WITHDRAWAL_COMPLETED',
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
          statusNote:
            (
              this.stringValue(
                input.data.failure_reason ??
                  input.data.failure_message ??
                  input.data.reason,
              ) ??
              (payoutReversed
                ? 'Xendit reported that the payout was reversed.'
                : 'Xendit reported that the payout failed.')
            ).slice(0, 1000),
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
  ): Promise<ProviderObject> {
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
    return response!;
  }

  private async reconcileCashOutStatus(
    transactionId: number,
    requesterId: number,
    providerStatusValue: string | undefined,
    sandboxAutoSettle: boolean,
    source: 'cash_out_submission' | 'cash_out_reconciliation',
  ) {
    const providerStatus = providerStatusValue?.toUpperCase();
    const completedByProvider = ['SUCCEEDED', 'COMPLETED'].includes(
      providerStatus ?? '',
    );
    const failedByProvider = ['FAILED', 'REJECTED', 'CANCELLED'].includes(
      providerStatus ?? '',
    );
    const reversedByProvider = providerStatus === 'REVERSED';
    const acceptedForSandbox = sandboxAutoSettle &&
      ['ACCEPTED', 'PENDING', 'PROCESSING', 'IN_PROGRESS'].includes(
        providerStatus ?? '',
      );
    if (
      !completedByProvider &&
      !failedByProvider &&
      !reversedByProvider &&
      !acceptedForSandbox
    ) {
      return false;
    }

    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "transactions" WHERE "id" = ${transactionId} FOR UPDATE`;
      const ledger = await tx.transaction.findUniqueOrThrow({
        where: { id: transactionId },
      });
      if (
        ledger.type !== 'cash_out' ||
        ledger.paymentStatus !== PaymentStatus.PENDING ||
        !ledger.accountId
      ) {
        return false;
      }
      const account = await tx.account.findUniqueOrThrow({
        where: { id: ledger.accountId },
        select: { userId: true },
      });
      if (account.userId !== requesterId) {
        throw new ForbiddenException(
          'You can only reconcile your own cash-out transactions',
        );
      }

      if (failedByProvider || reversedByProvider) {
        const actorId = await this.refundLedger(tx, ledger);
        const nextStatus = reversedByProvider
          ? PaymentStatus.REVERSED
          : PaymentStatus.FAILED;
        await tx.transaction.update({
          where: { id: ledger.id },
          data: {
            paymentStatus: nextStatus,
            status: 'failed',
            statusNote: `Xendit payout status: ${providerStatus}.`,
          },
        });
        await this.appendAudit(
          tx,
          actorId,
          reversedByProvider
            ? 'cash_out.reconciled_reversed'
            : 'cash_out.reconciled_failed',
          'Transaction',
          ledger.id,
          { referenceNo: ledger.referenceNo!, providerStatus, source },
        );
        return true;
      }

      await tx.transaction.update({
        where: { id: ledger.id },
        data: {
          paymentStatus: PaymentStatus.COMPLETED,
          status: 'success',
          statusNote: null,
        },
      });
      await this.appendAudit(
        tx,
        account.userId,
        'ACCOUNT_WITHDRAWAL_COMPLETED',
        'Transaction',
        ledger.id,
        {
          referenceNo: ledger.referenceNo!,
          providerStatus: providerStatus ?? 'ACCEPTED',
          settlementMode: acceptedForSandbox
            ? 'sandbox_auto_settle'
            : 'provider_confirmed',
          source,
        },
      );
      return true;
    });
  }

  private isSandboxAutoSettleEnabled() {
    const nodeEnvironment =
      this.config.get<string>('NODE_ENV') ?? 'development';
    const autoSettle = this.config
      .get<string>('XENDIT_SANDBOX_AUTO_SETTLE')
      ?.toLowerCase();
    const secret = this.config.get<string>('XENDIT_SECRET_KEY');
    return (
      nodeEnvironment !== 'production' &&
      autoSettle === 'true' &&
      secret?.startsWith('xnd_development_') === true
    );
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
      if (error.upstreamStatus === 429) {
        throw new HttpException(
          'Xendit rate limit reached; retry with the same idempotency key',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (error.upstreamStatus === 409) {
        throw new ConflictException(
          'Xendit detected a conflicting idempotency request',
        );
      }
      if (error.upstreamStatus >= 500) {
        throw new ServiceUnavailableException(
          'Xendit is temporarily unavailable; retry with the same idempotency key',
        );
      }
      if (refundOnPermanentFailure) {
        await this.failAndRefund(ledger.id);
      } else {
        await this.markCashInFailed(
          ledger.id,
          'Xendit rejected the invoice request.',
        );
      }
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
          statusNote: 'Xendit rejected the payout request.',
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

  private async markCashInFailed(transactionId: number, statusNote: string) {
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
          statusNote,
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
    await appendAuditEntry(tx, {
      userId,
      action,
      entityType,
      entityId,
      details,
    });
  }

  private verifyWebhookToken(token: string | undefined) {
    const expected = this.config.get<string>('XENDIT_WEBHOOK_TOKEN');
    if (!expected) {
      throw new ServiceUnavailableException(
        'Xendit webhook token is not configured',
      );
    }
    if (!token)
      throw new UnauthorizedException('Invalid Xendit callback token');
    const providedBuffer = Buffer.from(token);
    const expectedBuffer = Buffer.from(expected);
    if (
      providedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      throw new UnauthorizedException('Invalid Xendit callback token');
    }
  }

  private assertWebhookAmount(
    data: ProviderObject,
    expected: Prisma.Decimal,
    payout = false,
  ) {
    const currency = data.currency ?? data.source_currency;
    if (currency !== 'PHP') {
      throw new BadRequestException('Webhook currency does not match');
    }
    const usesMinorUnits = payout && data.source_amount !== undefined;
    const amount = payout
      ? (data.source_amount ?? data.amount)
      : (data.capture_amount ?? data.amount ?? data.request_amount);
    if (amount === undefined) {
      throw new BadRequestException('Webhook amount is required');
    }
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
    type: string | readonly string[],
    accountId: number,
    amount: number,
  ) {
    const types = typeof type === 'string' ? [type] : type;
    if (
      !types.includes(existing.type) ||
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
    input: PayoutDestination,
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

  private async resolvePersonalAccountId(
    accountId: number | null,
    userId: number,
  ) {
    if (accountId !== null) {
      const requestedAccount = await this.prisma.account.findUnique({
        where: { id: accountId },
      });
      if (requestedAccount && requestedAccount.userId !== userId) {
        throw new ForbiddenException(
          'You can only add funds to your own account',
        );
      }
      if (requestedAccount?.status === 'active') return requestedAccount.id;
    }

    return await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
      const activeAccount = await tx.account.findFirst({
        where: { userId, status: 'active' },
        orderBy: { id: 'asc' },
      });
      if (activeAccount) return activeAccount.id;
      const account = await tx.account.create({
        data: {
          userId,
          accountNumber: `NB-${randomUUID()}`,
          status: 'active',
        },
      });
      return account.id;
    });
  }

  private createInvoicePayload(
    referenceNo: string,
    amount: number,
    payerEmail: string,
    paymentMethod: string,
  ): ProviderObject {
    return {
      external_id: referenceNo,
      amount,
      payer_email: payerEmail,
      description:
        this.config.get<string>('XENDIT_INVOICE_DESCRIPTION') ??
        XENDIT_INVOICE_DEFAULTS.description,
      currency: XENDIT_INVOICE_DEFAULTS.currency,
      invoice_duration: XENDIT_INVOICE_DEFAULTS.durationSeconds,
      success_redirect_url: this.invoiceReturnUrl('success', referenceNo),
      failure_redirect_url: this.invoiceReturnUrl('failed', referenceNo),
      ...(paymentMethod !== 'ALL' && { payment_methods: [paymentMethod] }),
    };
  }

  private invoiceReturnUrl(status: 'success' | 'failed', referenceNo: string) {
    const frontendUrl = this.config.get<string>('FRONTEND_URL')?.trim();
    if (!frontendUrl) {
      throw new ServiceUnavailableException(
        'FRONTEND_URL must be configured before creating payment invoices',
      );
    }
    let frontendOrigin: URL;
    try {
      frontendOrigin = new URL(frontendUrl);
    } catch {
      throw new ServiceUnavailableException(
        'FRONTEND_URL must be an absolute frontend URL',
      );
    }
    const localHosts = new Set([
      'localhost',
      '127.0.0.1',
      '0.0.0.0',
      '[::1]',
    ]);
    if (
      this.config.get<string>('NODE_ENV') === 'production' &&
      (frontendOrigin.protocol !== 'https:' ||
        localHosts.has(frontendOrigin.hostname))
    ) {
      throw new ServiceUnavailableException(
        'FRONTEND_URL must be the public HTTPS frontend URL in production',
      );
    }
    const returnPath =
      status === 'success'
        ? XENDIT_INVOICE_DEFAULTS.successReturnPath
        : XENDIT_INVOICE_DEFAULTS.failureReturnPath;
    const url = new URL(returnPath, frontendOrigin);
    url.searchParams.set('referenceNo', referenceNo);
    return url.toString();
  }

  private assertInvoiceMatches(
    invoice: ProviderObject,
    ledger: Prisma.TransactionGetPayload<object>,
  ) {
    const externalId = this.stringValue(invoice.external_id);
    if (!externalId || externalId !== ledger.referenceNo) {
      throw new BadGatewayException(
        'Xendit invoice reference does not match the cash-in',
      );
    }
    if (invoice.currency !== XENDIT_INVOICE_DEFAULTS.currency) {
      throw new BadGatewayException(
        'Xendit invoice currency does not match the cash-in',
      );
    }
    const amount = invoice.amount;
    if (
      (typeof amount !== 'number' && typeof amount !== 'string') ||
      !/^\d+(\.\d{1,2})?$/.test(String(amount)) ||
      !new Prisma.Decimal(String(amount)).equals(ledger.amount)
    ) {
      throw new BadGatewayException(
        'Xendit invoice amount does not match the cash-in',
      );
    }
  }

  private toPaymentResponse(ledger: Prisma.TransactionGetPayload<object>) {
    return {
      transactionId: ledger.id,
      referenceNo: ledger.referenceNo,
      paymentStatus: ledger.paymentStatus,
      status: ledger.paymentStatus,
      invoiceId: ledger.type === 'cash_in' ? ledger.providerId : null,
      invoiceUrl: ledger.type === 'cash_in' ? ledger.checkoutUrl : null,
      paymentAction: ledger.checkoutUrl
        ? { type: 'REDIRECT', url: ledger.checkoutUrl }
        : null,
    };
  }

  private isHttpsUrl(value: string) {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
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
