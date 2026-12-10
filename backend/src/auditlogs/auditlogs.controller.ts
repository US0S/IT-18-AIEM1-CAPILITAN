import {
  Controller,
  Get,
  Param,
} from '@nestjs/common';
import { AuditlogsService } from './auditlogs.service';
import { Roles } from '../auth/roles.decorator';

@Controller('auditlogs')
@Roles('admin')
export class AuditlogsController {
  constructor(private readonly auditlogsService: AuditlogsService) {}

  @Get('verify')
  verify() {
    return this.auditlogsService.verify();
  }

  @Get()
  findAll() {
    return this.auditlogsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.auditlogsService.findOne(+id);
  }

}
