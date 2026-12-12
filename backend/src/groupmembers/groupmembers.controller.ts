import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { GroupmembersService } from './groupmembers.service';
import { CreateGroupmemberDto } from './dto/create-groupmember.dto';
import { JoinGroupByCodeDto } from './dto/join-group-by-code.dto';
import { UpdateGroupmemberDto } from './dto/update-groupmember.dto';
import { Roles } from '../auth/roles.decorator';
import { CreateMemberKickRequestDto } from './dto/create-member-kick-request.dto';
import { VoteMemberKickDto } from './dto/vote-member-kick.dto';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('groupmembers')
@Roles('member')
export class GroupmembersController {
  constructor(private readonly groupmembersService: GroupmembersService) {}

  @Post()
  create(
    @Body() createGroupmemberDto: CreateGroupmemberDto,
    @Req() request: AuthenticatedRequest,
  ) {
    if (createGroupmemberDto.inviteCode) {
      return this.groupmembersService.joinByInviteCode(
        request.user.id,
        createGroupmemberDto.inviteCode,
      );
    }
    return this.groupmembersService.create(createGroupmemberDto);
  }

  @Post('join')
  joinByInviteCode(
    @Body() input: JoinGroupByCodeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupmembersService.joinByInviteCode(
      request.user.id,
      input.inviteCode,
    );
  }

  @Patch(':groupId/members/:userId/role')
  updateMemberRole(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() input: UpdateGroupmemberDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupmembersService.updateMemberRole(
      groupId,
      userId,
      input,
      request.user,
    );
  }

  @Post(':groupId/kick-requests')
  initiateKickRequest(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() input: CreateMemberKickRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupmembersService.initiateKickRequest(
      groupId,
      input,
      request.user,
    );
  }

  @Get(':groupId/kick-requests')
  listKickRequests(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupmembersService.listKickRequests(groupId, request.user);
  }

  @Post('kick-requests/:requestId/vote')
  voteOnKickRequest(
    @Param('requestId', ParseIntPipe) requestId: number,
    @Body() input: VoteMemberKickDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupmembersService.voteOnKickRequest(
      requestId,
      input.decision,
      request.user,
    );
  }

  @Delete('kick-requests/:requestId')
  cancelKickRequest(
    @Param('requestId', ParseIntPipe) requestId: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.groupmembersService.cancelKickRequest(requestId, request.user);
  }

  @Get()
  findAll() {
    return this.groupmembersService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.groupmembersService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateGroupmemberDto: UpdateGroupmemberDto) {
    return this.groupmembersService.update(+id, updateGroupmemberDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.groupmembersService.remove(+id);
  }
}
