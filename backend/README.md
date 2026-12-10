# IT-18 Group Wallet API

NestJS group-wallet API using Prisma and PostgreSQL. The schema includes
personal accounts, group wallets, savings vaults, transactions, and supporting
membership, payment, receipt, and audit records.

All routes are mounted under `/api`; protected routes require a bearer token.
The complete schema, API route catalog, authorization strategy, examples,
planned security practices, hosting plan, and local setup are in
[`../docs/DEVELOPMENT_GUIDE.md`](../docs/DEVELOPMENT_GUIDE.md).

Xendit sandbox cash-in, cash-out, reconciliation, webhook setup, and curl
examples are documented in
[`docs/XENDIT_INTEGRATION.md`](docs/XENDIT_INTEGRATION.md).

Transaction detail responses and savings interest accrual use the shared
`Transaction` ledger. Savings vault interest is `0.0625% p.a.`; the migration
backfills existing zero-rate vaults and initializes `last_accrued_at` to the
migration time so historical balances are not credited retroactively.

## Quick start

```powershell
npm install
npx prisma generate
npx prisma migrate dev
npm run start:dev
```

The backend loads configuration from the project-root `../.env` first and
falls back to `backend/.env`. Copy the root `.env.example` to `.env`; configure
`DATABASE_URL` and a `JWT_SECRET` of at least 32 bytes. Prisma CLI commands
load the same root file through `prisma.config.ts`. Use `npm run prisma:seed`
only for development.
