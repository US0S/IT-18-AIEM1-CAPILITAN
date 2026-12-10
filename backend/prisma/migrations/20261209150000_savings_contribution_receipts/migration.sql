CREATE TABLE "savings_vaults" (
  "id" SERIAL NOT NULL,
  "user_id" INTEGER NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "balance" DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  "status" VARCHAR(20) NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "savings_vaults_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "savings_vaults_balance_nonnegative" CHECK ("balance" >= 0),
  CONSTRAINT "savings_vaults_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "transactions" ADD COLUMN "vault_id" INTEGER;
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_vault_id_fkey"
  FOREIGN KEY ("vault_id") REFERENCES "savings_vaults"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "contribution_payments" (
  "id" SERIAL NOT NULL,
  "due_id" INTEGER NOT NULL,
  "user_id" INTEGER NOT NULL,
  "transaction_id" INTEGER NOT NULL,
  "paid_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "contribution_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "contribution_payments_due_id_user_id_key" UNIQUE ("due_id", "user_id"),
  CONSTRAINT "contribution_payments_transaction_id_key" UNIQUE ("transaction_id"),
  CONSTRAINT "contribution_payments_due_id_fkey" FOREIGN KEY ("due_id") REFERENCES "contribution_dues"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contribution_payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "contribution_payments_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "receipts" (
  "id" SERIAL NOT NULL,
  "transaction_id" INTEGER NOT NULL,
  "user_id" INTEGER NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "mime_type" VARCHAR(100) NOT NULL,
  "content" BYTEA NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "receipts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "receipts_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "receipts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "receipts_transaction_id_idx" ON "receipts"("transaction_id");
