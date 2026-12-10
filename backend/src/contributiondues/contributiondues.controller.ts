import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { ContributionduesService } from './contributiondues.service';
import { CreateContributiondueDto } from './dto/create-contributiondue.dto';
import { PayContributiondueDto } from './dto/pay-contributiondue.dto';
import { UpdateContributiondueDto } from './dto/update-contributiondue.dto';

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

@Controller('contributiondues')
export class ContributionduesController {
  constructor(
    private readonly contributionduesService: ContributionduesService,
  ) {}

  @Post()
  create(
    @Body() createContributiondueDto: CreateContributiondueDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.contributionduesService.create(
      createContributiondueDto,
      request.user,
    );
  }

  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.contributionduesService.findAll(request.user);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.contributionduesService.findOne(id, request.user);
  }

  @Get(':id/status')
  status(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.contributionduesService.status(id, request.user);
  }

  @Post(':id/pay')
  pay(
    @Param('id', ParseIntPipe) id: number,
    @Body() input: PayContributiondueDto,
    @Headers('idempotency-key') key: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.contributionduesService.pay(id, input, key, request.user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateContributiondueDto: UpdateContributiondueDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.contributionduesService.update(
      id,
      updateContributiondueDto,
      request.user,
    );
  }

  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.contributionduesService.remove(id, request.user);
  }
}
