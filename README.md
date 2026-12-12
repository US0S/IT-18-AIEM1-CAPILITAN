# NexusBank

NexusBank is a NestJS/Prisma API and Nuxt application in `backend/` and
`frontend/`. Local configuration is centralized in this directory's ignored
`.env`; `.env.example` is the single safe template. The API uses the `/api`
prefix.

## Monorepo structure

- `.env.example` — grouped, non-secret defaults shared by both applications.
- `.gitignore` — excludes local credentials, dependencies, and build output.
- `.github/workflows/ci.yml` — validates/builds/tests the backend and type-checks/
  builds the frontend on pushes and pull requests.
- `backend/src/` — NestJS modules for authentication, accounts, groups,
  contribution dues/payments, savings vaults, withdrawals, receipts,
  transactions, audit logs, and Xendit.
- `backend/prisma/` — PostgreSQL schema and migrations; `prisma.config.ts`
  loads the root `.env` before Prisma CLI commands.
- `backend/src/common/testing/test-mocks.ts` — reusable dependency mocks for
  isolated Jest service/controller tests.
- `backend/postman/` — importable Collection v2.1, local environment template,
  and API coverage/runbook.
- `frontend/nuxt.config.ts` — loads the root `.env` and exposes only the public
  API base URL to the browser.
- `frontend/stores/auth.ts`, `frontend/composables/` — SSR-safe cookie-backed
  auth state, typed API access, status handling, idempotency headers, and PHP
  formatting.
- `frontend/pages/`, `frontend/layouts/`, `frontend/components/` — public,
  member, and administrator screens with responsive navigation.

Group members can join active wallets with a case-insensitive invitation code
through `POST /api/groupmembers/join`; joins are audited and the group list
includes the code for wallet members. Savings vault creation enforces a limit
of three active vaults per user; closing an empty vault releases a slot.
Group withdrawal approvals are capped to the number of eligible non-requester
members. Wallet owners can edit wallet settings and initiate member removal,
which requires two eligible member approvals before the member is removed.

## Local setup

1. Copy `.env.example` to `.env` and set a private JWT secret (at least 32
   bytes), database credentials, payout fingerprint key, and Xendit sandbox
   credentials as needed.
2. Ensure PostgreSQL is running and create the `nexusbank` database. Logout
   clears the client-side token; a copied bearer token remains valid until it
   expires (15 minutes by default).
3. In one terminal, from `backend/`, run:

   ```powershell
   npm install
   npx prisma validate
   npx prisma generate
   npx prisma migrate dev
   npm run build
   npm run start:dev
   ```

4. In a second terminal, from `frontend/`, run:

   ```powershell
   npm ci
   npm run dev
   ```

   Nuxt serves the UI on `http://localhost:3001` and sends API calls to
   `NUXT_PUBLIC_API_BASE` (`http://localhost:3000/api` by default).

5. Verify the public health endpoint with
   `curl.exe http://localhost:3000/api`.

## Verification

From `backend/`, run `npx prisma validate`, `npx prisma generate`,
`npm run build`, and `npm test -- --ci --runInBand --forceExit`.
From `frontend/`, run `npm ci`, `npm run typecheck`, and `npm run build`.
The Postman files in `backend/postman/` exercise implemented API routes,
including the vault, contribution payment/status, withdrawal governance,
receipt, and audit-chain flows. The runbook documents Xendit prerequisites.
Do not describe a Postman run as passing until the API and
database have actually been started and the collection has been executed.

The Xendit deposit, withdrawal, reconciliation, and webhook paths are documented
in [`backend/docs/XENDIT_INTEGRATION.md`](backend/docs/XENDIT_INTEGRATION.md).
Cash-in/out requires valid Xendit sandbox credentials and idempotency keys.
