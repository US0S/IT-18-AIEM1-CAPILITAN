import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { GroupwalletsService } from './groupwallets.service';
import { CreateGroupwalletDto } from './dto/create-groupwallet.dto';
import { UpdateGroupwalletDto } from './dto/update-groupwallet.dto';

@Controller('groupwallets')
export class GroupwalletsController {
  constructor(private readonly groupwalletsService: GroupwalletsService) {}

  @Post()
  create(@Body() createGroupwalletDto: CreateGroupwalletDto) {
    return this.groupwalletsService.create(createGroupwalletDto);
  }

  @Get()
  findAll() {
    return this.groupwalletsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.groupwalletsService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateGroupwalletDto: UpdateGroupwalletDto) {
    return this.groupwalletsService.update(+id, updateGroupwalletDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.groupwalletsService.remove(+id);
  }
}
