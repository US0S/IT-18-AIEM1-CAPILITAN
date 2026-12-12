import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { Roles } from '../auth/roles.decorator';
import { GroupwalletsService } from './groupwallets.service';
import { CreateGroupwalletDto } from './dto/create-groupwallet.dto';
import { UpdateGroupwalletDto } from './dto/update-groupwallet.dto';
import type { ListQuery } from '../common/list-query';

@Controller('groupwallets')
export class GroupwalletsController {
  constructor(private readonly groupwalletsService: GroupwalletsService) {}

  @Post()
  create(@Body() createGroupwalletDto: CreateGroupwalletDto, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.groupwalletsService.create(createGroupwalletDto, request.user);
  }

  @Get()
  findAll(
    @Req() request: Request & { user: AuthenticatedUser },
    @Query() query: ListQuery,
  ) {
    return this.groupwalletsService.findAll(request.user, query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.groupwalletsService.findOne(+id, request.user);
  }

  @Roles('admin')
  @Get(':id/admin-overview')
  adminOverview(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.groupwalletsService.adminOverview(id, request.user);
  }

  @Get(':groupId/members/:userId/public-profile')
  findPublicMemberProfile(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.groupwalletsService.findPublicMemberProfile(
      groupId,
      userId,
      request.user,
    );
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateGroupwalletDto: UpdateGroupwalletDto, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.groupwalletsService.update(+id, updateGroupwalletDto, request.user);
  }

  @Post(':id/leave')
  leave(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.groupwalletsService.leave(id, request.user);
  }

  @Post(':id/terminate')
  terminate(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: Request & { user: AuthenticatedUser },
  ) {
    return this.groupwalletsService.terminate(id, request.user);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() request: Request & { user: AuthenticatedUser }) {
    return this.groupwalletsService.remove(+id, request.user);
  }
}
