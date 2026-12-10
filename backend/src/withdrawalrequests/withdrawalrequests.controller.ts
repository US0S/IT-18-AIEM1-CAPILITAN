import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  BadRequestException,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { WithdrawalrequestsService } from './withdrawalrequests.service';
import { CreateWithdrawalrequestDto } from './dto/create-withdrawalrequest.dto';
import { UpdateWithdrawalrequestDto } from './dto/update-withdrawalrequest.dto';

@Controller('withdrawalrequests')
export class WithdrawalrequestsController {
  constructor(private readonly withdrawalrequestsService: WithdrawalrequestsService) {}

  @Post()
  create(@Body() createWithdrawalrequestDto: CreateWithdrawalrequestDto, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.withdrawalrequestsService.create(createWithdrawalrequestDto, request.user);
  }

  @Get()
  findAll(
    @Query('groupId') groupId: string | undefined,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    let parsedGroupId: number | undefined;
    if (groupId !== undefined) {
      parsedGroupId = Number(groupId);
      if (!Number.isInteger(parsedGroupId) || parsedGroupId < 1) {
        throw new BadRequestException('groupId must be a positive integer');
      }
    }
    return this.withdrawalrequestsService.findAll(request.user, parsedGroupId);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.withdrawalrequestsService.findOne(+id, request.user);
  }

  @Post(':id/reconcile')
  reconcile(
    @Param('id') id: string,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.withdrawalrequestsService.reconcile(+id, request.user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateWithdrawalrequestDto: UpdateWithdrawalrequestDto, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.withdrawalrequestsService.update(+id, updateWithdrawalrequestDto, request.user);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.withdrawalrequestsService.remove(+id, request.user);
  }
}
