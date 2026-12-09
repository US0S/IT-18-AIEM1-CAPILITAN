CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'REVERSED');

ALTER TYPE "TransactionStatus" ADD VALUE IF NOT EXISTS 'voided';

ALTER TABLE "transactions"
  ADD COLUMN "idempotency_key" VARCHAR(100),
  ADD COLUMN "payment_status" "PaymentStatus",
  ADD COLUMN "payment_channel" VARCHAR(30),
  ADD COLUMN "payment_return_url" TEXT,
  ADD COLUMN "provider_id" VARCHAR(100),
  ADD COLUMN "checkout_url" TEXT,
  ADD COLUMN "payout_channel" VARCHAR(30),
  ADD COLUMN "payout_details_hash" VARCHAR(64);

ALTER TABLE "withdrawal_requests"
  ADD COLUMN "payout_channel" VARCHAR(30),
  ADD COLUMN "payout_account_holder_name" VARCHAR(100),
  ADD COLUMN "payout_account_number" VARCHAR(100);

ALTER TABLE "audit_logs"
  ADD COLUMN "previous_hash" VARCHAR(64),
  ADD COLUMN "hash" VARCHAR(64),
  ADD COLUMN "details" JSONB;

CREATE UNIQUE INDEX "transactions_idempotency_key_key"
  ON "transactions"("idempotency_key");
CREATE UNIQUE INDEX "transactions_reference_no_key"
  ON "transactions"("reference_no");
CREATE UNIQUE INDEX "accounts_account_number_key"
  ON "accounts"("account_number");
CREATE UNIQUE INDEX "group_wallets_invite_code_key"
  ON "group_wallets"("invite_code");
CREATE UNIQUE INDEX "audit_logs_previous_hash_key"
  ON "audit_logs"("previous_hash");
CREATE UNIQUE INDEX "audit_logs_hash_key"
  ON "audit_logs"("hash");

ALTER TABLE "users"
  ALTER COLUMN "role" SET DEFAULT 'member';
ALTER TABLE "accounts"
  ALTER COLUMN "status" SET DEFAULT 'active';
ALTER TABLE "group_wallets"
  ALTER COLUMN "status" SET DEFAULT 'active';
ALTER TABLE "group_members"
  ALTER COLUMN "role" SET DEFAULT 'member';

ALTER TABLE "accounts"
  ADD CONSTRAINT "accounts_balance_nonnegative" CHECK ("balance" >= 0);
ALTER TABLE "group_wallets"
  ADD CONSTRAINT "group_wallets_balance_nonnegative" CHECK ("balance" >= 0);
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "withdrawal_requests"
  ADD CONSTRAINT "withdrawal_requests_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "contribution_dues"
  ADD CONSTRAINT "contribution_dues_amount_positive" CHECK ("amount" > 0);
