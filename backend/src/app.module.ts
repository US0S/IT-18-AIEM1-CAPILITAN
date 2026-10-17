import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AccountsModule } from './accounts/accounts.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { GroupwalletsModule } from './groupwallets/groupwallets.module';
import { GroupmembersModule } from './groupmembers/groupmembers.module';
import { WithdrawalrequestsModule } from './withdrawalrequests/withdrawalrequests.module';
import { WithdrawalapprovalsModule } from './withdrawalapprovals/withdrawalapprovals.module';
import { ContributionduesModule } from './contributiondues/contributiondues.module';
import { TransactionsModule } from './transactions/transactions.module';
import { AuditlogsModule } from './auditlogs/auditlogs.module';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    AccountsModule,
    UsersModule,
    GroupwalletsModule,
    GroupmembersModule,
    WithdrawalrequestsModule,
    WithdrawalapprovalsModule,
    ContributionduesModule,
    TransactionsModule,
    AuditlogsModule,
  ],
})
export class AppModule {}
