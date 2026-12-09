# Xendit sandbox payments

The integration uses the existing Prisma `Transaction` table as its payment
ledger; it does not add a parallel `PersonalTransaction` model. A payment
transaction is created as `PENDING` before contacting Xendit. Account and group
balances are only credited after a verified capture callback. Cash-outs reserve
the source balance under a PostgreSQL row lock and refund it exactly once after
a failed or reversed payout callback.

## Files and responsibilities

| File | Purpose |
| --- | --- |
| `src/xendit/xendit.module.ts` | Registers and exports the gateway service and controllers. |
| `src/xendit/xendit.service.ts` | Basic Auth requests, payment reservations, locking, webhook reconciliation, and chained audit writes. |
| `src/xendit/xendit.controller.ts` | Account cash-in/out and admin-only Xendit read endpoints. |
| `src/xendit/webhooks.controller.ts` | Public callback route; the callback token is checked in the service. |
| `src/xendit/dto/` | Validates payment, payout, query, and webhook payloads. |
| `prisma/schema.prisma` | Payment lifecycle enum, idempotency/provider fields, and payout destination fields. |
| `prisma/migrations/20261209110000_xendit_payments/migration.sql` | Payment columns, uniqueness, audit-chain columns, and monetary checks. |

`XENDIT_SECRET_KEY` is a development-mode key configured in the environment;
the application never logs it. Xendit calls use Basic Auth with the key as the
username and an empty password. Payment Requests use `POST /v3/payment_requests`
with API version `2024-11-11`; payouts use `POST /v2/payouts` with Xendit's
idempotency header. The payout route uses v2 because its recipient contract
accepts the bank/e-wallet details collected by this API without requiring
additional beneficiary-address data.

## Setup and migration

```powershell
cd backend
npm install
# Add DATABASE_URL, XENDIT_SECRET_KEY, XENDIT_WEBHOOK_TOKEN, and
# PAYOUT_IDEMPOTENCY_HMAC_KEY to .env. Keep the HMAC key stable so pending
# payout retries continue to match their original request.
npx prisma migrate dev --name xendit_payments
npx prisma generate
npm run build
npm run start:dev
```

The versioned migration is already included; `npx prisma migrate dev` applies
it and checks for schema drift. Review the migration against a development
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
a bearer access token. Reconciliation endpoints additionally require role
`admin`.

| Method and path | Result |
| --- | --- |
| `POST /api/accounts/:id/cash-in` | Creates a pending PHP cash-in and returns the Xendit redirect action. |
| `POST /api/accounts/:id/cash-out` | Atomically reserves funds and submits an idempotent PHP payout. |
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
    "paymentMethod": "GCASH",
    "successReturnUrl": "http://localhost:3001/payments/complete"
  }'
```

Example `201` response:

```json
{
  "transactionId": 81,
  "referenceNo": "CI-<generated-uuid>",
  "paymentStatus": "PENDING",
  "paymentAction": {
    "type": "REDIRECT",
    "url": "https://checkout.xendit.co/web/..."
  }
}
```

The redirect URL is derived from Xendit's `actions[].value`. Do not credit the
account based on the redirect or browser return; wait for `payment.capture`.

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
and funds stay reserved; retry with the same key and body. A definitive payout
rejection refunds the balance. Group withdrawal requests now collect the same
destination fields; when the required approvals are recorded, the group wallet
is reserved and a payout is submitted. Retrying an approval call for an already
approved request retries the same idempotent payout.

### Group withdrawal payloads

```json
{
  "groupId": 7,
  "requestedBy": 12,
  "amount": 500.00,
  "purpose": "Approved expense",
  "payoutChannel": "PH_BPI",
  "accountHolderName": "Juan Dela Cruz",
  "accountNumber": "1234567890"
}
```

After an owner/admin approves the required number of times, the system submits
the group payout with key `group-withdrawal-<request-id>`. Its source group
balance is reserved in the same transaction that creates the pending ledger
entry.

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
For local delivery, expose the server with a tunnel such as ngrok and configure
that public URL in the Xendit sandbox dashboard. A hand-sent callback tests
verification and reconciliation logic only; it does not prove that a real
sandbox payment or payout succeeded.

In Postman, set `baseUrl` and `accessToken` environment values, then create the
same requests shown above using `{{baseUrl}}/api/...`, bearer authorization,
the listed JSON body, and an `Idempotency-Key` header for initiation calls.
For the callback request, use the public webhook URL, JSON body, and
`x-callback-token` header; no bearer token is used on that endpoint.
