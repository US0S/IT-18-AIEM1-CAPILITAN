import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';
import { CreateWithdrawalapprovalDto } from './dto/create-withdrawalapproval.dto';
import { UpdateWithdrawalapprovalDto } from './dto/update-withdrawalapproval.dto';

@Controller('withdrawalapprovals')
export class WithdrawalapprovalsController {
  constructor(
    private readonly withdrawalapprovalsService: WithdrawalapprovalsService,
  ) {}

  @Post()
  create(
    @Body() createWithdrawalapprovalDto: CreateWithdrawalapprovalDto,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.withdrawalapprovalsService.create(
      createWithdrawalapprovalDto,
      request.user,
    );
  }

  @Get()
  findAll(@Req() request: Request & { user: AuthenticatedUser }) {
    return this.withdrawalapprovalsService.findAll(request.user);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.withdrawalapprovalsService.findOne(+id, request.user);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateWithdrawalapprovalDto: UpdateWithdrawalapprovalDto,
  ) {
    return this.withdrawalapprovalsService.update(
      +id,
      updateWithdrawalapprovalDto,
    );
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.withdrawalapprovalsService.remove(+id);
  }
}
