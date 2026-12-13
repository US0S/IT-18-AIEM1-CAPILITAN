ALTER TABLE "email_verifications"
  ADD COLUMN "purpose" VARCHAR(50) NOT NULL DEFAULT 'EMAIL_VERIFICATION',
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "verified_at" TIMESTAMP;

CREATE INDEX "email_verifications_user_purpose_expiry_idx"
  ON "email_verifications" ("user_id", "purpose", "expires_at");
