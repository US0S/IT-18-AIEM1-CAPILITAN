ALTER TABLE "withdrawal_requests"
  ADD COLUMN "approvals_required_snapshot" INTEGER;

UPDATE "withdrawal_requests" AS request
SET "approvals_required_snapshot" = wallet."approvals_required"
FROM "group_wallets" AS wallet
WHERE request."group_id" = wallet."id";

UPDATE "withdrawal_requests"
SET "approvals_required_snapshot" = 2
WHERE "approvals_required_snapshot" IS NULL;

ALTER TABLE "withdrawal_requests"
  ALTER COLUMN "approvals_required_snapshot" SET DEFAULT 2,
  ALTER COLUMN "approvals_required_snapshot" SET NOT NULL;

ALTER TABLE "withdrawal_requests"
  ADD CONSTRAINT "withdrawal_requests_approvals_snapshot_positive"
  CHECK ("approvals_required_snapshot" > 0);
