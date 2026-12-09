# NexusBank Postman E2E Runbook

Files in this folder:

- `nexusbank.postman_collection.json` — Postman Collection v2.1, with 6 ordered
  lifecycle folders and assertions on every request.
- `nexusbank-local.postman_environment.json` — local environment with blank
  credentials/tokens and sample-only test data.

The collection targets the routes that currently exist in `backend/src`. It
does not assume that features described in the project brief have already been
implemented.

## Coverage against this checkout

All **54 implemented route/method pairs** are represented:

| Controller | Implemented route/method pairs |
| --- | --- |
| Health | `GET /api` |
| Auth | `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout` |
| Users | `POST`, `GET /api/users`; `GET`, `PATCH`, `DELETE /api/users/:id` |
| Accounts | `POST`, `GET /api/accounts`; `GET`, `PATCH`, `DELETE /api/accounts/:id` |
| Group wallets | `POST`, `GET /api/groupwallets`; `GET`, `PATCH`, `DELETE /api/groupwallets/:id` |
| Group members | `POST`, `GET /api/groupmembers`; `GET`, `PATCH`, `DELETE /api/groupmembers/:id` |
| Contribution dues | `POST`, `GET /api/contributiondues`; `GET`, `PATCH`, `DELETE /api/contributiondues/:id` |
| Withdrawal requests | `POST`, `GET /api/withdrawalrequests`; `GET`, `PATCH`, `DELETE /api/withdrawalrequests/:id` |
| Withdrawal approvals | `POST`, `GET /api/withdrawalapprovals`; `GET`, `PATCH`, `DELETE /api/withdrawalapprovals/:id` |
| Transactions | `POST`, `GET /api/transactions`; `GET`, `PATCH`, `DELETE /api/transactions/:id` |
| Audit logs | `POST`, `GET /api/auditlogs`; `GET`, `PATCH`, `DELETE /api/auditlogs/:id` |
| Xendit | `POST /api/accounts/:id/cash-in`, `POST /api/accounts/:id/cash-out`, `GET /api/xendit/balance`, `GET /api/xendit/transactions`, `POST /api/webhooks/xendit` |
| **Route/method pair count** | **54** |

This repository currently has no savings-vault or receipt controllers, no
donation or contribution-due payment/status endpoints, no delinquency lock,
no six-hour withdrawal cooldown or quorum snapshotting, and no
`/api/auditlogs/verify` endpoint. Those features cannot be E2E-tested as API
behavior until their routes and service logic exist. `vaultId` and `receiptId`
are included as empty environment placeholders for future routes.

Observed behavior worth treating as gaps, not passing requirements:

- Public registration assigns the default `member` role; it cannot register an
  admin or establish a wallet owner role. Wallet ownership is set when the
  creator opens a group wallet. An initial admin must be bootstrapped.
- Logout currently returns a success message but does not revoke the JWT. The
  collection makes a follow-up authenticated request to expose this behavior.
- A group wallet owner can submit their own approval; the approval service
  checks the submitted approver ID and owner/admin eligibility but does not
  prevent the requester from approving their own withdrawal.
- The collection asserts that requester self-approval is rejected with 403.
  That assertion is expected to fail against the current service, which accepts
  the owner approval with 201.
- Invalid Xendit callback tokens return **403**, not 401. Cash-in completion
  handles `payment.capture`; `invoice.paid` is acknowledged as ignored.
- The API does not expose a route to verify the audit hash chain. It exposes
  admin-only audit-log CRUD routes; hash-chain verification is not an API
  operation in this checkout.

## Prepare the local backend

1. Configure the project-root `.env` (or `backend/.env`) using `.env.example`.
   Set PostgreSQL/JWT values and apply migrations. Start the API on port 3000.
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
   to be generated. The same cash-in key is deliberately reused by the replay
   and conflicting-input tests.

## Run order

Run the entire **NexusBank API - Local E2E** collection with **1 iteration**.
The six ordered folders are intended to run top-to-bottom:

1. **Auth & Users** — registers member fixtures, logs in the bootstrap admin
   and test users, creates/updates/deactivates users, checks protected profile
   reads, and documents the current logout behavior.
2. **Personal Accounts & Savings Vaults** — opens and reads the personal
   account and checks account ownership/RBAC. The folder name reserves the
   requested lifecycle section; there are no savings-vault routes in this
   checkout.
3. **Xendit Cash-In, Cash-Out & Webhooks** — creates a PHP/GCash cash-in,
   replays its idempotency key, completes it with a simulated `payment.capture`
   callback, exercises duplicate/invalid/unsupported callbacks, submits two
   sandbox payouts, and simulates success/failure callbacks. The Xendit
   balance/transaction requests require an admin token and working provider
   configuration.
4. **Group Wallets, Members & Dues** — creates a wallet and dues, adds a
   co-owner member for the approval scenario, checks non-member access, and
   records a contribution from the funded owner account into the group wallet.
   The repository has no due-status or delinquency API.
5. **Multi-Party Withdrawal Governance** — creates a withdrawal request,
   checks non-member, self-approval, and mismatched-approver rejection, records
   a co-owner-member and admin approval, and reaches the configured
   two-approval threshold. The self-approval assertion is expected to fail on
   the current code. The final approval submits a real sandbox payout and
   therefore requires a funded group wallet and Xendit configuration.
6. **Ledger, Receipts & Audit Log Verification** — exercises transaction and
   audit-log CRUD/RBAC and closes test account/group resources. There are no
   receipt routes or audit verification route in this backend.

Postman shows tests for each request in the **Test Results** tab. The
collection is generated for the current source; it has **not** been run
against a live server as part of file generation. Provider-dependent requests
will fail if the local Xendit sandbox is not configured.

## Negative and edge-case matrix

| Case | Expected/current result | Collection coverage |
| --- | --- | --- |
| Invalid registration DTO / invalid amount or channel | 400 validation error | Invalid registration request; DTO validation applies to cash-in/out |
| Missing or invalid bearer token | 401 | Accounts request without token; auth guard protects non-public routes |
| Admin-only route as member | 403 | User list and Xendit balance |
| Read another user's profile / create account for another user | 403 | Auth & Users; Accounts |
| Non-member reads group / requests group withdrawal | 403 | Group and governance folders |
| Callback token missing or wrong | 403 (current implementation) | Invalid callback request |
| Owner self-approves withdrawal | 403 expected; current implementation returns 201 | Governance folder; the test exposes the missing guard |
| Same idempotency key, same cash-in operation | Existing transaction replay | Cash-in replay request |
| Same idempotency key, different cash-in amount | 409 | Cash-in conflict request |
| Xendit provider rate limit | 429 if Xendit returns HTTP 429 | Requires a provider/sandbox condition; no deterministic local trigger |
| Withdrawal cooldown / delinquency lock / invoice.paid | Not implemented | Not asserted as successful features; invoice.paid is explicitly checked as ignored |
| `/auditlogs/verify` | No verification handler; `:id` route may match this path and fail during ID lookup | No synthetic request is included; do not treat it as hash-chain verification |

The current controllers expose only the routes listed in the coverage table.
The collection is not evidence that missing behavior works; add the backend
route/service implementation first, then add its request and assertions here.
