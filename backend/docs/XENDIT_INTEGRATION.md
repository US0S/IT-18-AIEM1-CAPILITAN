# Xendit sandbox payments

The integration uses the existing Prisma `Transaction` table as its payment
ledger; it does not add a parallel `PersonalTransaction` model. A cash-in
transaction is created as `PENDING` before contacting Xendit. Cash-ins use
`POST /v2/invoices` and can be verified by querying Xendit from the backend, so
local invoice creation and status sync do not require a public webhook tunnel.
Balances are credited only after Xendit reports that the invoice is paid. The
webhook remains available for deployed callback delivery. Cash-outs reserve
the source balance under a PostgreSQL row lock and refund it exactly once after
a failed or reversed payout callback.

## Files and responsibilities

| File | Purpose |
| --- | --- |
| `src/xendit/xendit.module.ts` | Registers and exports the gateway service and controllers. |
| `src/xendit/xendit.service.ts` | Basic Auth invoice/payout requests, payment reservations, status sync, locking, webhook reconciliation, and chained audit writes. |
| `src/xendit/xendit.config.ts` | Default PHP invoice description, duration, and payment return paths. |
| `src/accounts/accounts.controller.ts` | Authenticated account cash-in and invoice-sync endpoints. |
| `src/xendit/xendit.controller.ts` | Cash-out and admin-only Xendit read endpoints. |
| `src/xendit/webhooks.controller.ts` | Public callback route; the callback token is checked in the service. |
| `src/xendit/dto/` | Validates payment, payout, query, and webhook payloads. |
| `prisma/schema.prisma` | Payment lifecycle enum, idempotency/provider fields, and payout destination fields. |
| `prisma/migrations/20261209110000_xendit_payments/migration.sql` | Payment columns, uniqueness, audit-chain columns, and monetary checks. |

`XENDIT_SECRET_KEY` is a development-mode key configured only in the backend
environment; the application never logs it or sends it to the frontend. Xendit
calls use Basic Auth with the key as the username and an empty password.
Cash-ins create invoices with `POST /v2/invoices` and verify their status with
`GET /v2/invoices/:id`. The invoice `external_id` is the local transaction
reference, and the same idempotency key is used for retries. Payouts use
`POST /v2/payouts` with Xendit's idempotency header. Pending payouts can be
reconciled with `GET /v2/payouts/:id`; provider-confirmed failures are refunded
under a transaction row lock.

For local demonstrations only, `XENDIT_SANDBOX_AUTO_SETTLE=true` may be set
when `NODE_ENV` is not `production` and `XENDIT_SECRET_KEY` is a
`xnd_development_` key. An accepted/pending sandbox payout is then marked
`COMPLETED` locally so the application can be demonstrated without an
inbound webhook tunnel. This is a local simulation, not proof that a payout
settled at Xendit. The default is `false`; production never uses this shortcut.

## Setup and migration

```powershell
cd backend
npm install
# Copy the repository-root .env.example to .env and configure
# DATABASE_URL, JWT_SECRET, XENDIT_SECRET_KEY, and PAYOUT_IDEMPOTENCY_HMAC_KEY.
# Keep the Xendit secret on the backend only; keep the payout HMAC key stable.
npm run prisma:migrate:dev
npm run build
npm run start:dev
```

The root environment file should set `PORT=3000`, `FRONTEND_URL=http://localhost:3001`,
and `XENDIT_API_URL=https://api.xendit.co`. In `frontend/.env`, set
`NUXT_PUBLIC_API_BASE=http://localhost:3000/api`. The repository `.gitignore`
excludes `.env` files and CSVs; keep only placeholder values in `.env.example`.

For Vercel, set the backend `FRONTEND_URL` environment variable to the frontend
project's public HTTPS origin (without `/api`), for both Preview and Production,
then redeploy the backend. Do not use `localhost` or the backend API URL. The
backend rejects local or non-HTTPS return URLs in production. This only affects
invoices created after the new deployment; an existing Xendit checkout keeps
the return URL it was created with.

Use `npm run prisma:migrate:dev` to apply the included migrations, check for
schema drift, and regenerate the Prisma client. `npm run build` and
`npm run start:dev` also regenerate the client before use, preventing a stale
runtime client after schema changes. Review the migration against a development
database before running it. It adds database checks for nonnegative balances and positive monetary amounts,
so existing rows that violate those invariants must be corrected before
applying it. The unique indexes require existing account numbers, invite codes, and non-null
transaction references to be unique.

Configure Xendit's Payment Request and Payout callback URLs to:

```text
https://<public-host>/api/webhooks/xendit
```

Set the same callback verification token in Xendit's webhook configuration and
`XENDIT_WEBHOOK_TOKEN`. The callback endpoint accepts `payment.capture`,
`payout.succeeded` / `payout.failed` / `payout.reversed`, and their
`v3_payout.*` equivalents. Duplicate callbacks are safe to retry.

## Routes

All paths use the global `/api` prefix. All routes except the callback require
a bearer access token. Xendit balance and provider transaction reads are
admin-only; cash-out reconciliation is scoped to the authenticated user's
personal accounts.

| Method and path | Result |
| --- | --- |
| `POST /api/accounts/me/cash-in` | Creates an invoice for the authenticated user's active (or newly provisioned) personal account. |
| `POST /api/accounts/:id/cash-in` | Creates a pending PHP cash-in for the authenticated user's account. |
| `POST /api/accounts/me/cash-in/:referenceNo/sync` | Fetches invoice status directly from Xendit and credits the account once if paid. |
| `POST /api/accounts/:id/cash-out` | Atomically reserves funds and submits an idempotent PHP payout. |
| `POST /api/accounts/me/cash-out/reconcile` | Re-reads the authenticated user's pending payout statuses from Xendit and settles terminal results. |
| `GET /api/xendit/balance?currency=PHP` | Reads the Xendit cash balance. |
| `GET /api/xendit/transactions?limit=50` | Reads Xendit transaction history (limit 1–100). |
| `POST /api/webhooks/xendit` | Public, token-protected Xendit event receiver. |

Every cash-in/out call requires an `Idempotency-Key` header (8–100 characters).
Reuse the exact key and exact request body when retrying an uncertain request.
Reusing a key with different payment or destination details returns `409`.
Invalid DTOs return `400`; invalid webhook tokens return `403`; missing JWTs
return `401`; non-admin reconciliation requests return `403`; Xendit rate limits
return `429`.

### Cash-in

```bash
curl -X POST http://localhost:3000/api/accounts/42/cash-in \
  -H "Authorization: Bearer <access-token>" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: cashin-order-001" \
  -d '{
    "amount": 250.00,
    "paymentMethod": "GCASH"
  }'
```

Example `201` response:

```json
{
  "transactionId": 81,
  "referenceNo": "CI-<generated-uuid>",
  "invoiceId": "<xendit-invoice-id>",
  "invoiceUrl": "https://checkout-staging.xendit.co/...",
  "status": "PENDING",
  "paymentStatus": "PENDING",
  "paymentAction": {
    "type": "REDIRECT",
    "url": "https://checkout-staging.xendit.co/..."
  }
}
```

`paymentMethod` accepts `GCASH`, `PAYMAYA`, `QRPH`, or `ALL` (the default).
The redirect URL is Xendit's `invoice_url`; the frontend offers both an
embedded checkout attempt and a full-page checkout fallback. The return URL
contains the local reference number, but a browser return alone never credits
the account.

To reconcile after returning from checkout, or while testing locally, call:

```bash
curl -X POST \
  http://localhost:3000/api/accounts/me/cash-in/CI-<generated-uuid>/sync \
  -H "Authorization: Bearer <access-token>"
```

The backend fetches the invoice from Xendit and verifies its external ID,
currency, amount, and paid status before crediting the balance in a locked
database transaction. Repeating the sync is safe. Since this is an outbound
backend request, no ngrok/local tunnel is required for this flow.

### Cash-out

```bash
curl -X POST http://localhost:3000/api/accounts/42/cash-out \
  -H "Authorization: Bearer <access-token>" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: cashout-order-001" \
  -d '{
    "amount": 100.00,
    "channelCode": "PH_GCASH",
    "accountHolderName": "Juan Dela Cruz",
    "accountNumber": "09171234567"
  }'
```

Example `201` response:

```json
{
  "transactionId": 82,
  "referenceNo": "CO-<generated-uuid>",
  "paymentStatus": "PENDING",
  "paymentAction": null
}
```

Supported channels are `PH_GCASH`, `PH_PAYMAYA`, `PH_BDO`, and `PH_BPI`.
If Xendit times out or returns a retryable failure, the ledger remains pending
and funds stay reserved; retry with the same key and body. Use the cash-out
reconciliation endpoint from the transactions page to query pending provider
statuses without a webhook tunnel. A definitive payout rejection refunds the
balance. Group withdrawal approvals are internal
transfers, not Xendit payouts. Once the required quorum approves, the transaction
locks the group wallet and requester's active personal account, then debits the
group and credits that account atomically. Group withdrawal requests do not
include payout channel or destination details.

### Group withdrawal request payload

```json
{
  "groupId": 7,
  "amount": 500.00,
  "purpose": "Approved expense"
}
```

The authenticated user's ID is assigned by the backend. After the required
approvals, funds are credited directly to that user's personal NexusBank
account.

### Balance and transaction reconciliation

These are admin-only and use Xendit's read-only `Balance` and `Transaction`
permissions:

```bash
curl "http://localhost:3000/api/xendit/balance?currency=PHP" \
  -H "Authorization: Bearer <admin-access-token>"

curl "http://localhost:3000/api/xendit/transactions?limit=50" \
  -H "Authorization: Bearer <admin-access-token>"
```

Example balance response:

```json
{ "balance": 123456.78 }
```

Example transaction-history response:

```json
{
  "has_more": false,
  "data": [
    {
      "id": "txn_sandbox-example",
      "type": "PAYMENT",
      "status": "SUCCESS",
      "reference_id": "CI-<generated-uuid>",
      "currency": "PHP",
      "amount": 250.0,
      "cashflow": "MONEY_IN"
    }
  ]
}
```

Compare Xendit's returned `balance` and transaction entries with the local
ledger using `reference_id`/`referenceNo`; Xendit fees and settlement timing
mean balances are not necessarily equal until those effects are accounted for.

### Simulating callbacks

Use the `referenceNo` returned by the initiation request and the configured
callback token. A capture callback for the `payment.capture` event:

```bash
curl -X POST http://localhost:3000/api/webhooks/xendit \
  -H "Content-Type: application/json" \
  -H "x-callback-token: <XENDIT_WEBHOOK_TOKEN>" \
  -d '{
    "event": "payment.capture",
    "data": {
      "payment_id": "py-sandbox-example",
      "reference_id": "CI-<generated-uuid>",
      "currency": "PHP",
      "request_amount": 250.00
    }
  }'
```

A payout rejection callback refunds a pending cash-out once:

```bash
curl -X POST http://localhost:3000/api/webhooks/xendit \
  -H "Content-Type: application/json" \
  -H "x-callback-token: <XENDIT_WEBHOOK_TOKEN>" \
  -d '{
    "event": "v3_payout.failed",
    "data": {
      "payout_id": "po-sandbox-example",
      "reference_id": "CO-<generated-uuid>",
      "source_currency": "PHP",
      "source_amount": 10000
    }
  }'
```

For payout success, use the same body with `"event": "v3_payout.succeeded"`
and `"status": "SUCCEEDED"`; it changes the payment ledger to `COMPLETED`
without changing the already-reserved balance. A duplicate callback returns
`200` with `{"received":true,"duplicate":true}`.

Payout callback `source_amount` is represented in minor units (100 PHP is
`10000`); older payout callbacks with an `amount` field use major units.
For local webhook delivery, expose the server with a tunnel such as ngrok and
configure that public URL in the Xendit sandbox dashboard. This is separate
from invoice status sync. A hand-sent callback tests verification and
reconciliation logic only; it does not prove that a real sandbox payment or
payout succeeded.

In Postman, set `baseUrl` and `accessToken` environment values, then create the
same requests shown above using `{{baseUrl}}/api/...`, bearer authorization,
the listed JSON body, and an `Idempotency-Key` header for initiation calls.
For the callback request, use the public webhook URL, JSON body, and
`x-callback-token` header; no bearer token is used on that endpoint.
