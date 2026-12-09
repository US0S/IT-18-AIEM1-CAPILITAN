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
import { CashInDto } from './dto/cash-in.dto';
import { CashOutDto } from './dto/cash-out.dto';
import { TransactionsQueryDto } from './dto/transactions-query.dto';
import { XenditService } from './xendit.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller()
export class XenditController {
  constructor(private readonly xenditService: XenditService) {}

  @Post('accounts/:id/cash-in')
  cashIn(
    @Param('id', ParseIntPipe) accountId: number,
    @Body() input: CashInDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.xenditService.cashIn(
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
