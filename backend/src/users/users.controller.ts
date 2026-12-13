import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Roles } from '../auth/roles.decorator';
import { AuthenticatedUser } from '../auth/auth.types';
import { UpdateProfileDto } from './dto/update-profile.dto';
import type { ListQuery } from '../common/list-query';
import { RequestEmailChangeDto, ConfirmEmailChangeDto } from './dto/change-email.dto';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('me/change-email/otp')
  requestEmailChange(
    @Body() input: RequestEmailChangeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.requestEmailChange(
      request.user,
      input.currentPassword,
      input.newEmail,
    );
  }

  @Patch('me/change-email')
  confirmEmailChange(
    @Body() input: ConfirmEmailChangeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.confirmEmailChange(
      request.user,
      input.currentPassword,
      input.newEmail,
      input.otp,
    );
  }

  @Roles('admin')
  @Post()
  create(
    @Body() createUserDto: CreateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.createByAdmin(request.user.id, createUserDto);
  }

  @Roles('admin')
  @Get()
  findAll(@Query() query: ListQuery) {
    return this.usersService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.usersService.findOne(+id, request.user);
  }

  @Get(':id/profile')
  getProfile(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.usersService.getProfile(+id, request.user);
  }

  @Put(':id/profile')
  updateProfile(
    @Param('id') id: string,
    @Body() input: UpdateProfileDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.updateProfile(+id, input, request.user);
  }

  @Roles('admin')
  @Patch(':id/status')
  setStatus(
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.setStatus(+id, isActive, request.user);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.usersService.update(+id, updateUserDto, request.user);
  }

  @Roles('admin')
  @Delete(':id')
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.usersService.remove(+id, request.user);
  }
}
