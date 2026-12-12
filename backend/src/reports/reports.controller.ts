import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Req,
} from '@nestjs/common';

import { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
  ) {}

  @Get('personal')
  getPersonalReport(
    @Req() request: Request & {
      user: AuthenticatedUser;
    },
  ) {
    return this.reportsService.getPersonalReport(
      request.user,
    );
  }

  @Get('group/:id')
  getGroupReport(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: Request & {
      user: AuthenticatedUser;
    },
  ) {
    return this.reportsService.getGroupReport(
      id,
      request.user,
    );
  }
}