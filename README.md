# NexusBank Backend

NexusBank is a NestJS and Prisma API for managing personal and group savings.
It provides authentication, personal accounts, group wallets, savings vaults,
contribution dues, withdrawals, transactions, receipts, audit logs, and Xendit
sandbox payment integration.

All application routes are mounted under `/api` on port `3000` by default.

## Technology Stack

- NestJS
- TypeScript
- Prisma ORM
- PostgreSQL
- JWT authentication and bcrypt password hashing
- Jest for unit and end-to-end tests
- Xendit sandbox APIs

## Project Structure

```text
.
|-- .env.example          # Local environment template
|-- backend/
|   |-- docs/             # Integration documentation
|   |-- postman/          # Postman collection, environment, and runbook
|   |-- prisma/           # Database schema and migrations
|   |-- src/              # NestJS modules and application services
|   |-- test/             # End-to-end tests
|   `-- package.json      # Backend scripts and dependencies
`-- README.md
```

## Main Features

- Member registration, login, password reset, logout, and profile management
- Personal account and balance management
- Group wallet creation and case-insensitive invitation codes
- Member join, removal, and approval governance
- Savings vault deposits and withdrawals
- Contribution dues and recorded payments
- Withdrawal requests and eligible-member approvals
- Immutable audit-chain entries
- PDF, PNG, and JPEG receipt uploads
- Xendit cash-in, cash-out, reconciliation, and webhook processing

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL
- An optional Xendit sandbox account for payment testing

## Local Setup

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Create a PostgreSQL database named `nexusbank`, then set the database,
   JWT, and seed values in `.env`.

   ```text
   DATABASE_URL=postgresql://postgres:password@localhost:5432/nexusbank?schema=public
   JWT_SECRET=<a-random-secret-at-least-32-characters>
   ```

3. Install dependencies and apply the database migrations:

   ```powershell
   cd backend
   npm install
   npm run prisma:migrate:deploy
   npm run prisma:generate
   ```

4. Start the API:

   ```powershell
   npm run start:dev
   ```

5. Verify the public health endpoint:

   ```powershell
   curl.exe http://localhost:3000/api
   ```

## Local Sample Accounts

Passwords are never stored in this README or `.env.example`. Set them in the
ignored project-root `.env`, then use the matching bootstrap or seed command.
The listed email addresses are configuration examples or seed identities.

| Account                    | Email                | Password environment variable  | Role   | Setup command         |
| -------------------------- | -------------------- | ------------------------------ | ------ | --------------------- |
| Local Administrator        | `admin@example.com`  |
| `BOOTSTRAP_ADMIN_PASSWORD` | Administrator        | `npm run auth:bootstrap-admin` |
| Sample Member              | `member@example.com` | `SEED_DEFAULT_PASSWORD`        | Member | `npm run prisma:seed` |

Existing Administrator accounts can be bootstrapped with the following credentials:
| Sample Admin | `admin2@gmail.com` | Password | z9sGsTyXjDbz1q95U-8TrMtXAlKkj7947aC5lX318hc |

For a local administrator, set these values in `.env` before running the
bootstrap command:

```text
BOOTSTRAP_ADMIN_EMAIL=admin@example.com
BOOTSTRAP_ADMIN_NAME=Local Administrator
BOOTSTRAP_ADMIN_PASSWORD=<a-password-with-at-least-12-characters>
```

```powershell
npm run auth:bootstrap-admin
```

Set `BOOTSTRAP_ADMIN_ON_STARTUP=true` only for development when the
administrator should also be synchronized during application startup.
Startup bootstrap is blocked in production.

## API Authentication

Authenticate through:

```text
POST /api/auth/login
```

Send the returned bearer token in protected requests:

```text
Authorization: Bearer <token>
```

Registration and login OTP endpoints are public. Login resets the account's
revoked-token state, while logout revokes the current authorization token.

## Available API Areas

| Area                 | Base route                 |
| -------------------- | -------------------------- |
| Authentication       | `/api/auth`                |
| Accounts             | `/api/accounts`            |
| Users                | `/api/users`               |
| Group wallets        | `/api/groupwallets`        |
| Group members        | `/api/groupmembers`        |
| Contribution dues    | `/api/contributiondues`    |
| Savings vaults       | `/api/savingsvaults`       |
| Withdrawal requests  | `/api/withdrawalrequests`  |
| Withdrawal approvals | `/api/withdrawalapprovals` |
| Transactions         | `/api/transactions`        |
| Receipts             | `/api/receipts`            |
| Audit logs           | `/api/auditlogs`           |
| Administration       | `/api/admin`               |
| Xendit               | `/api/xendit`              |

Import `backend/postman/NexusBank_Final_API.postman_collection.json` and select
`backend/postman/NexusBank_Local.postman_environment.json` for API testing.
Follow `backend/postman/END_TO_END_RUNBOOK.md` for setup and execution.

## Testing

Run validation and tests from `backend/`:

```powershell
npm run build
npm run lint
npm test -- --ci --runInBand --forceExit
npm run test:e2e
```

Run Prisma validation separately when changing the schema:

```powershell
npx prisma validate --config ./prisma.config.ts
npx prisma generate --config ./prisma.config.ts
```

## Xendit Integration

Cash-in, cash-out, reconciliation, and webhook setup is documented in
[`backend/docs/XENDIT_INTEGRATION.md`](backend/docs/XENDIT_INTEGRATION.md).
Configure the sandbox credentials and webhook token in `.env`. Payment
operations require the appropriate Xendit sandbox configuration and
idempotency keys.
