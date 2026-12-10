# NexusBank Postman E2E Runbook

Files in this folder:

- `nexusbank.postman_collection.json` — Postman Collection v2.1, with 6 ordered
  lifecycle folders and assertions on every request.
- `nexusbank-local.postman_environment.json` — local environment with blank
  credentials/tokens and sample-only test data.

The collection targets the implemented routes in `backend/src`, including the
vault, contribution payment/status, receipt, and audit verification workflows.
It requires local PostgreSQL migrations and Xendit sandbox credentials for
provider-dependent tests.

## Coverage against this checkout

All **66 implemented route/method pairs** are represented:

| Controller | Implemented route/method pairs |
| --- | --- |
| Health | `GET /api` |
| Auth | `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout` |
| Users | `POST`, `GET /api/users`; `GET`, `PATCH`, `DELETE /api/users/:id` |
| Accounts | `POST`, `GET /api/accounts`; `GET`, `PATCH`, `DELETE /api/accounts/:id` |
| Group wallets | `POST`, `GET /api/groupwallets`; `GET`, `PATCH`, `DELETE /api/groupwallets/:id` |
| Group members | `POST`, `GET /api/groupmembers`; `GET`, `PATCH`, `DELETE /api/groupmembers/:id` |
| Contribution dues | `POST`, `GET /api/contributiondues`; `GET`, `PATCH`, `DELETE /api/contributiondues/:id`; `GET /api/contributiondues/:id/status`; `POST /api/contributiondues/:id/pay` |
| Savings vaults | `POST`, `GET /api/savingsvaults`; `GET`, `DELETE /api/savingsvaults/:id`; `POST /api/savingsvaults/:id/deposit`, `/withdraw` |
| Receipts | `POST`, `GET /api/receipts`; `GET /api/receipts/:id/download` |
| Withdrawal requests | `POST`, `GET /api/withdrawalrequests`; `GET`, `PATCH`, `DELETE /api/withdrawalrequests/:id` |
| Withdrawal approvals | `POST`, `GET /api/withdrawalapprovals`; `GET`, `PATCH`, `DELETE /api/withdrawalapprovals/:id` |
| Transactions | `POST`, `GET /api/transactions`; `GET`, `PATCH`, `DELETE /api/transactions/:id` |
| Audit logs | `POST`, `GET /api/auditlogs`; `GET`, `PATCH`, `DELETE /api/auditlogs/:id`; `GET /api/auditlogs/verify` |
| Xendit | `POST /api/accounts/:id/cash-in`, `POST /api/accounts/:id/cash-out`, `GET /api/xendit/balance`, `GET /api/xendit/transactions`, `POST /api/webhooks/xendit` |
| **Route/method pair count** | **66** |

Behavior and prerequisites to understand before running:

- Public registration assigns the default `member` role; it cannot register an
  admin or establish a wallet owner role. Wallet ownership is set when the
  creator opens a group wallet. An initial admin must be bootstrapped.
- Logout clears the client-side token only. A copied bearer token remains
  valid until it expires (15 minutes by default); no server-side revocation is
  provided.
- A withdrawal request snapshots the group's required approval count. A second
  request for that group within six hours returns 429. The requester cannot
  approve their own request; separate eligible approvers must meet the snapshot.
  Recorded approval decisions cannot be edited or deleted.
- Invalid Xendit callback tokens return **401**. `payment.capture` and
  `invoice.paid` settle a cash-in once; duplicate callbacks are acknowledged
  without crediting the account again.
- Audit entries use a SHA-256 chain, are immutable through the API, and can be
  checked using the admin-only `/api/auditlogs/verify` endpoint.
- Ledger transactions and withdrawal approval decisions are immutable; use
  their designated reversal/governance flows rather than editing history.
- Receipt data is stored in PostgreSQL as binary content; uploads are limited
  to 5 MB and PDF/PNG/JPEG signatures are checked.

## Prepare the local backend

1. Configure the project-root `.env` using `.env.example`. Set PostgreSQL/JWT
   values, then apply the new migrations from `backend/` with
   `npm run prisma:migrate:deploy`. Start the API on port 3000.
2. Ensure an active admin exists. If needed, set `BOOTSTRAP_ADMIN_EMAIL`,
   `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` in the ignored local
   `.env`, then run from `backend/`:

   ```powershell
   npm run auth:bootstrap-admin
   ```

   The bootstrap command refuses to create another admin when an active admin
   already exists.
3. For the payment sections, configure Xendit **sandbox** credentials in the
   local `.env`, including `XENDIT_SECRET_KEY` and `XENDIT_WEBHOOK_TOKEN`.
   Never paste or commit `XENDIT_SECRET_KEY`. The callback token is also
   sensitive; copy it locally only into the Postman environment.
4. Verify the service is reachable at `http://localhost:3000/api`.

## Import and configure Postman

1. In Postman, choose **Import** and import
   `nexusbank.postman_collection.json` and
   `nexusbank-local.postman_environment.json`.
2. Select the **NexusBank - Local** environment. Set:
   - `adminEmail` and `adminPassword` to the bootstrap admin credentials.
   - `testPassword` to a local-only password of at least 12 characters.
   - `xenditCallbackToken` to the local `XENDIT_WEBHOOK_TOKEN` value.
   - Keep `baseUrl` as `http://localhost:3000/api` unless the API runs
     elsewhere.
3. Keep the environment local/private. Do not export populated tokens or
   callback credentials, and do not commit a populated environment file.
4. The collection creates test users with run-specific
   `@csu.example.test` addresses. Before a fresh run, clear `runId`, the saved
   IDs/tokens, and the three idempotency-key variables in the active
   environment. This causes a new run ID and new `{{$guid}}` idempotency keys
   to be generated. The cash-in and vault deposit keys are deliberately reused
   by their replay tests.

## Run order

Run the entire **NexusBank API - Local E2E** collection with **1 iteration**.
The six ordered folders are intended to run top-to-bottom:

1. **Auth & Users** — registers member fixtures, logs in the bootstrap admin
   and test users, creates/updates/deactivates users, checks protected profile
   reads, and verifies logout does not revoke the bearer token server-side.
2. **Personal Accounts & Savings Vaults** — opens and reads the personal
   account, creates a zero-balance vault, and checks account ownership/RBAC.
3. **Xendit Cash-In, Cash-Out & Webhooks** — creates a PHP/GCash cash-in,
   replays its idempotency key, completes it with a simulated `payment.capture`
   callback, exercises duplicate/invalid callbacks and the duplicate
   `invoice.paid` path, submits sandbox payouts, and exercises vault deposit
   idempotency and withdrawal after cash-in funds the personal account.
   Xendit balance/transaction requests require an admin token and working
   provider configuration.
4. **Group Wallets, Members & Dues** — creates a wallet and due, adds a
   co-owner member for the approval scenario, checks non-member access, records
   a group contribution, checks the due dashboard, and pays the due using the
   owner's personal account.
5. **Multi-Party Withdrawal Governance** — creates one request, verifies the
   six-hour cooldown, checks non-member and self-approval rejection, then uses
   distinct eligible approvals to meet the quorum snapshot. The final approval
   submits a real sandbox payout and requires a funded group wallet and Xendit
   configuration.
6. **Ledger, Receipts & Audit Log Verification** — exercises transaction
   reads, confirms ledger and audit records cannot be changed or deleted,
   uploads/downloads a small PDF receipt, verifies the chain, and checks
   cleanup restrictions for paid dues and approved withdrawals.

Postman shows tests for each request in the **Test Results** tab. The collection
has not been run against the live backend in this task. Provider-dependent
requests require a configured Xendit sandbox, and the migration must be applied
before the new workflows can run.

## Negative and edge-case matrix

| Case | Expected/current result | Collection coverage |
| --- | --- | --- |
| Invalid registration DTO / invalid amount or channel | 400 validation error | Invalid registration request; DTO validation applies to cash-in/out |
| Missing or invalid bearer token | 401 | Accounts request without token; auth guard protects non-public routes |
| Admin-only route as member | 403 | User list and Xendit balance |
| Read another user's profile / create account for another user | 403 | Auth & Users; Accounts |
| Non-member reads group / requests group withdrawal | 403 | Group and governance folders |
| Callback token missing or wrong | 401 | Invalid callback request |
| Owner self-approves withdrawal | 403 | Governance folder |
| Same idempotency key, same cash-in operation | Existing transaction replay | Cash-in replay request |
| Same idempotency key, different cash-in amount | 409 | Cash-in conflict request |
| Xendit provider rate limit | 429 if Xendit returns HTTP 429 | Requires a provider/sandbox condition; no deterministic local trigger |
| Withdrawal cooldown | 429 within six hours per group wallet | Governance folder |
| Overdue unpaid contribution | 403 when requesting a group withdrawal | Service enforced; due-payment status endpoint covers the source state |
| Duplicate `invoice.paid` after settlement | 200 with `duplicate: true`; no second credit | Xendit folder |
| Edit/delete ledger transaction or approval | 409 | Ledger and governance folders |
| Modify/delete an audit entry | 409 | Audit folder |
| Modify/delete a paid contribution due or approved withdrawal | 409 | Cleanup requests |

The collection is test input, not evidence that any live workflow has passed.
