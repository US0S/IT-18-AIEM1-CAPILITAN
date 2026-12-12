import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { CreateSavingsvaultDto } from './dto/create-savingsvault.dto';
import { VaultAmountDto } from './dto/vault-amount.dto';
import { SavingsvaultsService } from './savingsvaults.service';
import { SavingsUnlockOtpDto, SavingsUnlockVerifyDto } from './dto/savings-unlock.dto';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('savingsvaults')
export class SavingsvaultsController {
  constructor(private readonly savingsvaultsService: SavingsvaultsService) {}

  @Post('unlock/otp')
  requestUnlockOtp(
    @Body() input: SavingsUnlockOtpDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.savingsvaultsService.requestUnlockOtp(input.password, request.user);
  }

  @Post('unlock/verify')
  verifyUnlockOtp(
    @Body() input: SavingsUnlockVerifyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.savingsvaultsService.verifyUnlockOtp(input.otp, request.user);
  }

  @Post()
  create(
    @Body() input: CreateSavingsvaultDto,
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.create(input, request.user);
  }

  @Get()
  findAll(
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.findAll(request.user);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.findOne(id, request.user);
  }

  @Post(':id/accrue-interest')
  accrueInterest(
    @Param('id', ParseIntPipe) id: number,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.accrueInterest(
      id,
      key,
      request.user,
    );
  }

  @Post(':id/deposit')
  deposit(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: VaultAmountDto,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.moveFunds(
      id,
      input.accountId,
      input.amount,
      key,
      request.user,
      'deposit',
    );
  }

  @Post(':id/withdraw')
  withdraw(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: VaultAmountDto,
    @Headers('idempotency-key') key: string | undefined,
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.moveFunds(
      id,
      input.accountId,
      input.amount,
      key,
      request.user,
      'withdraw',
    );
  }

  @Delete(':id')
  close(
    @Param('id', ParseIntPipe) id: number,
    @Headers('x-savings-token') savingsToken: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    this.savingsvaultsService.assertSavingsAccess(request.user, savingsToken);
    return this.savingsvaultsService.close(id, request.user);
  }
}
