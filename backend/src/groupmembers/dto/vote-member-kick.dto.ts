import { IsIn } from 'class-validator';

export class VoteMemberKickDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';
}
