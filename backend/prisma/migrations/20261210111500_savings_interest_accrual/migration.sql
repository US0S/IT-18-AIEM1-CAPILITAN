ALTER TABLE "savings_vaults"
  ALTER COLUMN "interest_rate" TYPE DECIMAL(6,4)
    USING "interest_rate"::DECIMAL(6,4),
  ALTER COLUMN "interest_rate" SET DEFAULT 0.0625,
  ADD COLUMN "last_accrued_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "savings_vaults"
SET "interest_rate" = 0.0625
WHERE "interest_rate" = 0.0000;
