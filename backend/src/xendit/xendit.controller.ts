import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../auth/roles.decorator';
import { AuthenticatedUser } from '../auth/auth.types';
import { CashOutDto } from './dto/cash-out.dto';
import {
  AccountWithdrawalDto,
  ConfirmAccountWithdrawalDto,
} from './dto/account-withdrawal.dto';
import { TransactionsQueryDto } from './dto/transactions-query.dto';
import { XenditService } from './xendit.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller()
export class XenditController {
  constructor(private readonly xenditService: XenditService) {}

  @Post('accounts/me/withdraw/otp')
  requestMeWithdrawalOtp(
    @Body() input: AccountWithdrawalDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.xenditService.requestAccountWithdrawalOtp(null, input, request.user);
  }

  @Post('accounts/me/withdraw')
  withdrawMe(
    @Body() input: ConfirmAccountWithdrawalDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.xenditService.confirmAccountWithdrawal(
      null,
      input,
      idempotencyKey,
      request.user,
    );
  }

  @Post('accounts/:id/withdraw/otp')
  requestWithdrawalOtp(
    @Param('id', ParseIntPipe) accountId: number,
    @Body() input: AccountWithdrawalDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.xenditService.requestAccountWithdrawalOtp(accountId, input, request.user);
  }

  @Post('accounts/:id/withdraw')
  withdraw(
    @Param('id', ParseIntPipe) accountId: number,
    @Body() input: ConfirmAccountWithdrawalDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.xenditService.confirmAccountWithdrawal(
      accountId,
      input,
      idempotencyKey,
      request.user,
    );
  }

  @Post('accounts/:id/cash-out')
  cashOut(
    @Param('id', ParseIntPipe) accountId: number,
    @Body() input: CashOutDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.xenditService.cashOut(
      accountId,
      input.amount,
      input,
      idempotencyKey,
      request.user,
    );
  }

  @Roles('admin')
  @Get('xendit/balance')
  getBalance() {
    return this.xenditService.getBalance();
  }

  @Roles('admin')
  @Get('xendit/transactions')
  getTransactions(@Query() query: TransactionsQueryDto) {
    return this.xenditService.getTransactions(query);
  }
}
