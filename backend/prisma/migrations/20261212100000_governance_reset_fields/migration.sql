ALTER TABLE "withdrawal_requests"
  ADD COLUMN "required_admin_approvals_snapshot" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "required_member_approvals_snapshot" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "email_verifications" (
  "id" SERIAL NOT NULL,
  "user_id" INTEGER NOT NULL,
  "email" VARCHAR(100) NOT NULL,
  "otp_hash" VARCHAR(64) NOT NULL,
  "expires_at" TIMESTAMP NOT NULL,
  "consumed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "email_verifications_email_expires_at_idx"
  ON "email_verifications"("email", "expires_at");

ALTER TABLE "email_verifications"
  ADD CONSTRAINT "email_verifications_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
