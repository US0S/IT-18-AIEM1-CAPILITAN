# IT-18 Group Wallet API

NestJS group-wallet API using Prisma and PostgreSQL. The database contains
users, personal accounts, group wallets, memberships, contribution dues,
withdrawal requests and approvals, transactions, and audit logs only.

All routes are mounted under `/api`; protected routes require a bearer token.
The complete schema, API route catalog, authorization strategy, examples,
planned security practices, hosting plan, and local setup are in
[`../docs/DEVELOPMENT_GUIDE.md`](../docs/DEVELOPMENT_GUIDE.md).

## Quick start

```powershell
npm install
npx prisma generate
npx prisma migrate dev
npm run start:dev
```

Set `DATABASE_URL` and an `AUTH_JWT_SECRET` of at least 32 bytes before
starting the application. Use `npm run prisma:seed` only for development.
