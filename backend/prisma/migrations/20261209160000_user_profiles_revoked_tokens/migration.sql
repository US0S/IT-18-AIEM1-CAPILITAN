ALTER TABLE "users"
  ADD COLUMN "first_name" VARCHAR(100),
  ADD COLUMN "last_name" VARCHAR(100),
  ADD COLUMN "nickname" VARCHAR(50),
  ADD COLUMN "student_id" VARCHAR(50),
  ADD COLUMN "program" VARCHAR(100),
  ADD COLUMN "year_level" VARCHAR(30),
  ADD COLUMN "contact_number" VARCHAR(30),
  ADD COLUMN "address" VARCHAR(255);

UPDATE "users"
SET
  "first_name" = split_part("full_name", ' ', 1),
  "last_name" = CASE
    WHEN position(' ' IN "full_name") > 0
      THEN substring("full_name" FROM position(' ' IN "full_name") + 1)
    ELSE ''
  END
WHERE "first_name" IS NULL;

ALTER TABLE "savings_vaults"
  ADD COLUMN "interest_rate" DECIMAL(5,2) NOT NULL DEFAULT 0.00;

CREATE TABLE "revoked_tokens" (
  "id" SERIAL NOT NULL,
  "jti" VARCHAR(36) NOT NULL,
  "user_id" INTEGER NOT NULL,
  "expires_at" TIMESTAMP NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "revoked_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "revoked_tokens_jti_key" UNIQUE ("jti"),
  CONSTRAINT "revoked_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "revoked_tokens_expires_at_idx" ON "revoked_tokens"("expires_at");
