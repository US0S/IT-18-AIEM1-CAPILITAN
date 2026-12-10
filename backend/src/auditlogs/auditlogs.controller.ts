import {
  Controller,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import { AuditlogsService } from './auditlogs.service';
import { Roles } from '../auth/roles.decorator';
import type { ListQuery } from '../common/list-query';

@Controller('auditlogs')
@Roles('admin')
export class AuditlogsController {
  constructor(private readonly auditlogsService: AuditlogsService) {}

  @Get('verify')
  verify() {
    return this.auditlogsService.verify();
  }

  @Get()
  findAll(@Query() query: ListQuery) {
    return this.auditlogsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.auditlogsService.findOne(+id);
  }

}
