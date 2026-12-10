import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuthenticatedUser } from '../auth/auth.types';
import { PaymentStatus, Prisma, SavingsVault } from '../generated/prisma/client';
import { appendAuditEntry } from '../auditlogs/audit-chain';
import { PrismaService } from '../prisma/prisma.service';
import { AccrueInterestDto } from './dto/accrue-interest.dto';
import { CreateSavingsvaultDto } from './dto/create-savingsvault.dto';

export const STANDARD_SAVINGS_APY = 0.0625;
export const MAX_ACTIVE_VAULTS_PER_USER = 3;
const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class SavingsvaultsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateSavingsvaultDto, requester: AuthenticatedUser) {
    this.assertNonAdmin(requester);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${requester.id} FOR UPDATE`;
      const activeVaultCount = await tx.savingsVault.count({
        where: { userId: requester.id, status: 'active' },
      });
      if (activeVaultCount >= MAX_ACTIVE_VAULTS_PER_USER) {
        throw new BadRequestException(
          'You have reached the maximum limit of 3 active savings vaults. Close an existing zero-balance vault before creating a new one.',
        );
      }

      return tx.savingsVault.create({
        data: {
          name: input.name.trim(),
          userId: requester.id,
          interestRate: new Prisma.Decimal(STANDARD_SAVINGS_APY),
          lastAccruedAt: new Date(),
        },
      });
    });
  }

  async accrueInterest(
    id: number,
    input: AccrueInterestDto,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
  ) {
    this.assertNonAdmin(requester);
    if (
      input.simulateDays !== undefined &&
      (!Number.isInteger(input.simulateDays) ||
        input.simulateDays < 1 ||
        input.simulateDays > 36500)
    ) {
      throw new BadRequestException('simulateDays must be between 1 and 36500');
    }

    await this.findOne(id, requester);
    const key = this.requireIdempotencyKey(idempotencyKey);
    const previous = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (previous) return this.replayInterest(previous, id, requester);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "savings_vaults" WHERE "id" = ${id} FOR UPDATE`;
        const vault = await tx.savingsVault.findUnique({ where: { id } });
        if (!vault) throw new NotFoundException('Savings vault not found');
        this.assertOwner(vault, requester);
        if (vault.status !== 'active') {
          throw new BadRequestException('Savings vault is closed');
        }
        if (!vault.balance.gt(0)) {
          throw new BadRequestException(
            'Savings vault must have a positive balance to accrue interest',
          );
        }

        const now = new Date();
        const periodStart = vault.lastAccruedAt ?? vault.createdAt;
        const daysElapsed =
          input.simulateDays ??
          Math.floor((now.getTime() - periodStart.getTime()) / MILLIS_PER_DAY);
        if (daysElapsed <= 0) {
          return {
            transactionId: null,
            interestEarned: '0.00',
            daysAccrued: 0,
            vault,
          };
        }

        const unroundedInterest = vault.balance
          .mul(new Prisma.Decimal(STANDARD_SAVINGS_APY))
          .div(100)
          .mul(daysElapsed)
          .div(365);
        let interest = new Prisma.Decimal(unroundedInterest.toFixed(2));
        if (unroundedInterest.gt(0) && interest.isZero()) {
          interest = new Prisma.Decimal('0.01');
        }

        const lastAccruedAt =
          input.simulateDays === undefined
            ? new Date(periodStart.getTime() + daysElapsed * MILLIS_PER_DAY)
            : now;
        const updatedVault = await tx.savingsVault.update({
          where: { id },
          data: {
            balance: { increment: interest },
            lastAccruedAt,
          },
        });
        const transaction = await tx.transaction.create({
          data: {
            type: 'vault_interest',
            amount: interest,
            status: 'success',
            paymentStatus: PaymentStatus.COMPLETED,
            vaultId: id,
            referenceNo: `INT-${randomUUID()}`,
            idempotencyKey: key,
          },
        });
        await appendAuditEntry(tx, {
          userId: requester.id,
          action: 'savings_vault.interest_accrued',
          entityType: 'SavingsVault',
          entityId: id,
          details: {
            transactionId: transaction.id,
            interestEarned: interest.toFixed(2),
            daysAccrued: daysElapsed,
            balanceAfter: updatedVault.balance.toFixed(2),
          },
        });

        return {
          transactionId: transaction.id,
          interestEarned: interest.toFixed(2),
          daysAccrued: daysElapsed,
          vault: updatedVault,
        };
      });
    } catch (error) {
      if (!this.isCode(error, 'P2002')) throw error;
      const replay = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: key },
      });
      if (!replay) throw error;
      return this.replayInterest(replay, id, requester);
    }
  }

  findAll(requester: AuthenticatedUser) {
    this.assertNonAdmin(requester);
    return this.prisma.savingsVault.findMany({
      where: { userId: requester.id },
      orderBy: { id: 'asc' },
    });
  }

  async findOne(id: number, requester: AuthenticatedUser) {
    this.assertNonAdmin(requester);
    const vault = await this.prisma.savingsVault.findUnique({ where: { id } });
    if (!vault) throw new NotFoundException('Savings vault not found');
    this.assertOwner(vault, requester);
    return vault;
  }

  async moveFunds(
    id: number,
    accountId: number,
    amount: number,
    idempotencyKey: string | undefined,
    requester: AuthenticatedUser,
    direction: 'deposit' | 'withdraw',
  ) {
    this.assertNonAdmin(requester);
    const key = this.requireIdempotencyKey(idempotencyKey);
    const type = direction === 'deposit' ? 'vault_deposit' : 'vault_withdrawal';
    const value = new Prisma.Decimal(amount);
    const vault = await this.prisma.savingsVault.findUnique({ where: { id } });
    if (!vault) throw new NotFoundException('Savings vault not found');
    this.assertOwner(vault, requester);
    const sourceAccount = await this.prisma.account.findUnique({
      where: { id: accountId },
    });
    if (
      !sourceAccount ||
      (sourceAccount.userId !== requester.id && requester.role !== 'admin')
    ) {
      throw new ForbiddenException(
        'You can only move funds using your own account',
      );
    }
    const previous = await this.prisma.transaction.findUnique({
      where: { idempotencyKey: key },
    });
    if (previous)
      return this.assertReplay(previous, id, accountId, type, value);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "savings_vaults" WHERE "id" = ${id} FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${accountId} FOR UPDATE`;
        const vault = await tx.savingsVault.findUnique({ where: { id } });
        if (!vault) throw new NotFoundException('Savings vault not found');
        this.assertOwner(vault, requester);
        const account = await tx.account.findUnique({
          where: { id: accountId },
        });
        if (
          !account ||
          (account.userId !== requester.id && requester.role !== 'admin')
        ) {
          throw new ForbiddenException(
            'You can only move funds using your own account',
          );
        }
        if (account.status !== 'active') {
          throw new BadRequestException('Account is not active');
        }
        if (vault.status !== 'active') {
          throw new BadRequestException('Savings vault is closed');
        }
        if (direction === 'withdraw' && vault.balance.lt(value)) {
          throw new BadRequestException('Insufficient savings vault balance');
        }
        if (direction === 'deposit' && account.balance.lt(value)) {
          throw new BadRequestException('Insufficient account balance');
        }
        const transaction = await tx.transaction.create({
          data: {
            type,
            amount: value,
            status: 'success',
            accountId,
            vaultId: id,
            idempotencyKey: key,
            referenceNo: `SV-${randomUUID()}`,
          },
        });
        await tx.savingsVault.update({
          where: { id },
          data: {
            balance:
              direction === 'deposit'
                ? { increment: value }
                : { decrement: value },
          },
        });
        await tx.account.update({
          where: { id: accountId },
          data: {
            balance:
              direction === 'deposit'
                ? { decrement: value }
                : { increment: value },
          },
        });
        await appendAuditEntry(tx, {
          userId: requester.id,
          action: `savings_vault.${direction}`,
          entityType: 'SavingsVault',
          entityId: id,
          details: {
            transactionId: transaction.id,
            amount: value.toFixed(2),
          },
        });
        return transaction;
      });
    } catch (error) {
      if (!this.isCode(error, 'P2002')) throw error;
      const replay = await this.prisma.transaction.findUnique({
        where: { idempotencyKey: key },
      });
      if (!replay) throw error;
      return this.assertReplay(replay, id, accountId, type, value);
    }
  }

  async close(id: number, requester: AuthenticatedUser) {
    this.assertNonAdmin(requester);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "savings_vaults" WHERE "id" = ${id} FOR UPDATE`;
      const vault = await tx.savingsVault.findUnique({ where: { id } });
      if (!vault) throw new NotFoundException('Savings vault not found');
      this.assertOwner(vault, requester);
      if (vault.balance.gt(0)) {
        throw new ConflictException(
          'Withdraw the remaining balance before closing this vault',
        );
      }
      return tx.savingsVault.update({
        where: { id },
        data: { status: 'closed' },
      });
    });
  }

  private assertOwner(vault: SavingsVault, requester: AuthenticatedUser) {
    if (vault.userId !== requester.id) {
      throw new ForbiddenException(
        'You can only access your own savings vaults',
      );
    }
  }

  private assertNonAdmin(requester: AuthenticatedUser) {
    if (requester.role === 'admin') {
      throw new ForbiddenException('Administrators cannot operate savings vaults');
    }
  }

  private assertReplay(
    transaction: {
      vaultId: number | null;
      accountId: number | null;
      type: string;
      amount: Prisma.Decimal;
    },
    vaultId: number,
    accountId: number,
    type: string,
    amount: Prisma.Decimal,
  ) {
    if (
      transaction.vaultId !== vaultId ||
      transaction.accountId !== accountId ||
      transaction.type !== type ||
      !transaction.amount.equals(amount)
    ) {
      throw new ConflictException(
        'Idempotency-Key was already used for a different operation',
      );
    }
    return transaction;
  }

  private async replayInterest(
    transaction: {
      id: number;
      vaultId: number | null;
      type: string;
      amount: Prisma.Decimal;
    },
    vaultId: number,
    requester: AuthenticatedUser,
  ) {
    if (transaction.type !== 'vault_interest' || transaction.vaultId !== vaultId) {
      throw new ConflictException(
        'Idempotency-Key was already used for a different operation',
      );
    }
    return {
      transactionId: transaction.id,
      interestEarned: transaction.amount.toFixed(2),
      daysAccrued: null,
      vault: await this.findOne(vaultId, requester),
    };
  }

  private requireIdempotencyKey(key: string | undefined) {
    if (!key || key.length > 100) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required',
      );
    }
    return key;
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
