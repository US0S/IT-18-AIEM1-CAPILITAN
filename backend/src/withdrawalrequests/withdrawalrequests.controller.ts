import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { WithdrawalrequestsService } from './withdrawalrequests.service';
import { CreateWithdrawalrequestDto } from './dto/create-withdrawalrequest.dto';
import { UpdateWithdrawalrequestDto } from './dto/update-withdrawalrequest.dto';

@Controller('withdrawalrequests')
export class WithdrawalrequestsController {
  constructor(private readonly withdrawalrequestsService: WithdrawalrequestsService) {}

  @Post()
  create(@Body() createWithdrawalrequestDto: CreateWithdrawalrequestDto) {
    return this.withdrawalrequestsService.create(createWithdrawalrequestDto);
  }

  @Get()
  findAll() {
    return this.withdrawalrequestsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.withdrawalrequestsService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateWithdrawalrequestDto: UpdateWithdrawalrequestDto) {
    return this.withdrawalrequestsService.update(+id, updateWithdrawalrequestDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.withdrawalrequestsService.remove(+id);
  }
}
