import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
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
import { XenditModule } from './xendit/xendit.module';
import { SavingsvaultsModule } from './savingsvaults/savingsvaults.module';
import { ReceiptsModule } from './receipts/receipts.module';
import { AdminModule } from './admin/admin.module';
import { ReportsModule } from './reports/reports.module';

function validateEnvironment(config: Record<string, unknown>) {
  const getValue = (name: string) => {
    const value = config[name];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  };

  const databaseUrl = getValue('DATABASE_URL');
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be configured');
  }
  try {
    const parsedDatabaseUrl = new URL(databaseUrl);
    if (!['postgres:', 'postgresql:'].includes(parsedDatabaseUrl.protocol)) {
      throw new Error();
    }
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL');
  }

  const jwtSecret = getValue('JWT_SECRET') ?? getValue('AUTH_JWT_SECRET');
  if (!jwtSecret || Buffer.byteLength(jwtSecret) < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes');
  }

  const tokenTtl =
    getValue('JWT_EXPIRES_IN') ??
    getValue('AUTH_ACCESS_TOKEN_TTL_SECONDS') ??
    '900';
  if (
    !/^\d+$/.test(tokenTtl) ||
    Number(tokenTtl) < 1 ||
    Number(tokenTtl) > 86400
  ) {
    throw new Error('JWT_EXPIRES_IN must be between 1 and 86400 seconds');
  }

  const port = getValue('PORT') ?? '3000';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('PORT must be between 1 and 65535');
  }

  const nodeEnvironment = getValue('NODE_ENV') ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnvironment)) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  for (const name of [
    'SEED_DEMO_DATA',
    'XENDIT_SANDBOX_AUTO_SETTLE',
    'BOOTSTRAP_ADMIN_ON_STARTUP',
  ]) {
    const value = getValue(name);
    if (value && !['true', 'false'].includes(value.toLowerCase())) {
      throw new Error(`${name} must be true or false`);
    }
  }

  if (
    nodeEnvironment === 'production' &&
    getValue('BOOTSTRAP_ADMIN_ON_STARTUP')?.toLowerCase() === 'true'
  ) {
    throw new Error('BOOTSTRAP_ADMIN_ON_STARTUP is only allowed in development');
  }

  for (const name of ['FRONTEND_URL', 'BACKEND_URL']) {
    const value = getValue(name);
    if (!value) continue;
    try {
      if (!['http:', 'https:'].includes(new URL(value).protocol))
        throw new Error();
    } catch {
      throw new Error(`${name} must be a valid HTTP(S) URL`);
    }
  }

  const xenditApiUrl = getValue('XENDIT_API_URL');
  if (xenditApiUrl) {
    try {
      if (new URL(xenditApiUrl).protocol !== 'https:') throw new Error();
    } catch {
      throw new Error('XENDIT_API_URL must be a valid HTTPS URL');
    }
  }

  return {
    ...config,
    AUTH_JWT_SECRET: jwtSecret,
    AUTH_ACCESS_TOKEN_TTL_SECONDS: tokenTtl,
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../.env', '.env'],
      validate: validateEnvironment,
    }),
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
    XenditModule,
    SavingsvaultsModule,
    ReceiptsModule,
    AdminModule,
    ReportsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
