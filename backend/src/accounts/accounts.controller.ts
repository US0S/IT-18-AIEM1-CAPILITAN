import { Controller, Get, Post, Body, Patch, Param, Delete, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { AccountsService } from './accounts.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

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
