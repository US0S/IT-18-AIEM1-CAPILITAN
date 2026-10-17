import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { WithdrawalapprovalsService } from './withdrawalapprovals.service';
import { CreateWithdrawalapprovalDto } from './dto/create-withdrawalapproval.dto';
import { UpdateWithdrawalapprovalDto } from './dto/update-withdrawalapproval.dto';

@Controller('withdrawalapprovals')
export class WithdrawalapprovalsController {
  constructor(private readonly withdrawalapprovalsService: WithdrawalapprovalsService) {}

  @Post()
  create(@Body() createWithdrawalapprovalDto: CreateWithdrawalapprovalDto) {
    return this.withdrawalapprovalsService.create(createWithdrawalapprovalDto);
  }

  @Get()
  findAll() {
    return this.withdrawalapprovalsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.withdrawalapprovalsService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateWithdrawalapprovalDto: UpdateWithdrawalapprovalDto) {
    return this.withdrawalapprovalsService.update(+id, updateWithdrawalapprovalDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.withdrawalapprovalsService.remove(+id);
  }
}
