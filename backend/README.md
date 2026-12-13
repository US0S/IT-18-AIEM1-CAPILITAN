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
falls back to `backend/.env`. Copy the root `.env.example` or
`backend/.env.example` to the corresponding ignored `.env`; configure a local
PostgreSQL `DATABASE_URL` and a `JWT_SECRET` of at least 32 bytes. Prisma CLI
commands load the same root file through `prisma.config.ts`. Use
`npm run prisma:seed` only for development.

## Vercel serverless deployment

The backend exposes `/api` and `/api/*` through the Node.js functions in
`api/`. In Vercel, use the backend directory as Root Directory, Framework
Preset `Other`, Install Command `npm ci`, Build Command `npm run build`, and
leave Output Directory blank. Set a production `JWT_SECRET`, `FRONTEND_URL`,
`BACKEND_URL`, and `CORS_ORIGINS`; attach the Prisma Postgres integration so
the database variables are available. Runtime selects the first valid
PostgreSQL URL in this order: `DATABASE_URL_POOLED`, `PRISMA_DATABASE_URL`,
`DATABASE_URL`, `POSTGRES_URL`. Prisma CLI operations prefer the direct
`POSTGRES_URL`, then `DATABASE_URL`. `prisma+postgres://` Accelerate URLs are
not accepted by this project's `@prisma/adapter-pg`; use an injected
`postgres://` or `postgresql://` URL.

Apply migrations explicitly before using the production API:

```powershell
npm run prisma:migrate:deploy
```

Do not run `prisma migrate dev` against production.

To migrate or seed the remote database from a local checkout without changing
the local `.env`, pull Vercel settings to `.env.vercel` and export the direct
URL only in the current PowerShell session:

```powershell
vercel env pull .env.vercel --environment production
$entry = Get-Content .env.vercel | Where-Object { $_ -match '^POSTGRES_URL=' } | Select-Object -First 1
$env:POSTGRES_URL = $entry.Substring('POSTGRES_URL='.Length).Trim('"')
npx prisma migrate deploy --config prisma.config.ts
```

For intentional demo seeding, set a private `SEED_DEFAULT_PASSWORD` in the
same shell, then run `npx prisma db seed --config prisma.config.ts`. The
`.env.vercel` file is ignored; never pull into or overwrite the local `.env`.
Use the direct `POSTGRES_URL` host, port, database, username, and password in
pgAdmin 4 and set SSL mode to **Require** to inspect the remote Prisma Postgres
database. Local pgAdmin continues using the local `.env` URL at
`localhost:5432`.
