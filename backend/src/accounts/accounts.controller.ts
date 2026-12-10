import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Headers,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { CashInDto } from '../xendit/dto/cash-in.dto';
import { XenditService } from '../xendit/xendit.service';
import { AccountsService } from './accounts.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@Controller('accounts')
export class AccountsController {
  constructor(
    private readonly accountsService: AccountsService,
    private readonly xenditService: XenditService,
  ) {}

  @Post('me/cash-in')
  cashInForMe(
    @Body() input: CashInDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.xenditService.cashIn(
      null,
      input,
      idempotencyKey,
      request.user,
    );
  }

  @Post('me/cash-in/:referenceNo/sync')
  syncCashIn(
    @Param('referenceNo') referenceNo: string,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.xenditService.syncCashIn(referenceNo, request.user);
  }

  @Post('me/cash-out/reconcile')
  reconcileCashOuts(@Req() request: Request & { user: AuthenticatedUser }) {
    return this.xenditService.reconcileCashOuts(request.user);
  }

  @Post(':id/cash-in')
  cashIn(
    @Param('id', ParseIntPipe) accountId: number,
    @Body() input: CashInDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.xenditService.cashIn(
      accountId,
      input,
      idempotencyKey,
      request.user,
    );
  }

  @Post()
  create(@Body() createAccountDto: CreateAccountDto, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.accountsService.create(createAccountDto, request.user);
  }

  @Get()
  findAll(@Req() request: Request & { user: AuthenticatedUser }) {
    return this.accountsService.findAll(request.user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.accountsService.findOne(+id, request.user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateAccountDto: UpdateAccountDto, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.accountsService.update(+id, updateAccountDto, request.user);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.accountsService.remove(+id, request.user);
  }
}
