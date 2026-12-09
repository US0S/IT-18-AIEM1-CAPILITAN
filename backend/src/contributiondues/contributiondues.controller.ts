import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { ContributionduesService } from './contributiondues.service';
import { CreateContributiondueDto } from './dto/create-contributiondue.dto';
import { UpdateContributiondueDto } from './dto/update-contributiondue.dto';

@Controller('contributiondues')
export class ContributionduesController {
  constructor(private readonly contributionduesService: ContributionduesService) {}

  @Post()
  create(@Body() createContributiondueDto: CreateContributiondueDto) {
    return this.contributionduesService.create(createContributiondueDto);
  }

  @Get()
  findAll() {
    return this.contributionduesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.contributionduesService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateContributiondueDto: UpdateContributiondueDto) {
    return this.contributionduesService.update(+id, updateContributiondueDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.contributionduesService.remove(+id);
  }
}
