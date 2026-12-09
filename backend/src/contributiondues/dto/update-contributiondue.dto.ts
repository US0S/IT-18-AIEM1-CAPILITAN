import { PartialType } from '@nestjs/mapped-types';
import { CreateContributiondueDto } from './create-contributiondue.dto';

export class UpdateContributiondueDto extends PartialType(CreateContributiondueDto) {}
