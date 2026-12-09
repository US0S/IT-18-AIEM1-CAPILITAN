import { PartialType } from '@nestjs/mapped-types';
import { CreateGroupwalletDto } from './create-groupwallet.dto';

export class UpdateGroupwalletDto extends PartialType(CreateGroupwalletDto) {}
