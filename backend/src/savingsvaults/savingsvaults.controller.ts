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
import { AccrueInterestDto } from './dto/accrue-interest.dto';
import { CreateSavingsvaultDto } from './dto/create-savingsvault.dto';
import { VaultAmountDto } from './dto/vault-amount.dto';
import { SavingsvaultsService } from './savingsvaults.service';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('savingsvaults')
export class SavingsvaultsController {
  constructor(private readonly savingsvaultsService: SavingsvaultsService) {}

  @Post()
  create(
    @Body() input: CreateSavingsvaultDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.savingsvaultsService.create(input, request.user);
  }

  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.savingsvaultsService.findAll(request.user);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.savingsvaultsService.findOne(id, request.user);
  }

  @Post(':id/accrue-interest')
  accrueInterest(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: AccrueInterestDto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.savingsvaultsService.accrueInterest(
      id,
      input,
      key,
      request.user,
    );
  }

  @Post(':id/deposit')
  deposit(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: VaultAmountDto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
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
    @Req() request: AuthenticatedRequest,
  ) {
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
    @Req() request: AuthenticatedRequest,
  ) {
    return this.savingsvaultsService.close(id, request.user);
  }
}
