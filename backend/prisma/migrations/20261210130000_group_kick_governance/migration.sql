CREATE TYPE "MemberKickRequestStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED'
);

CREATE TYPE "MemberKickDecision" AS ENUM ('APPROVE', 'REJECT');

CREATE TABLE "member_kick_requests" (
  "id" SERIAL NOT NULL,
  "group_id" INTEGER NOT NULL,
  "target_user_id" INTEGER NOT NULL,
  "initiated_by" INTEGER NOT NULL,
  "reason" TEXT,
  "approvals_required" INTEGER NOT NULL DEFAULT 2,
  "status" "MemberKickRequestStatus" NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_kick_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_kick_requests_group_id_fkey"
    FOREIGN KEY ("group_id") REFERENCES "group_wallets"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "member_kick_requests_target_user_id_fkey"
    FOREIGN KEY ("target_user_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "member_kick_requests_initiated_by_fkey"
    FOREIGN KEY ("initiated_by") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "member_kick_approvals" (
  "id" SERIAL NOT NULL,
  "kick_request_id" INTEGER NOT NULL,
  "voter_id" INTEGER NOT NULL,
  "decision" "MemberKickDecision" NOT NULL,
  "decided_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_kick_approvals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "member_kick_approvals_kick_request_id_fkey"
    FOREIGN KEY ("kick_request_id") REFERENCES "member_kick_requests"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "member_kick_approvals_voter_id_fkey"
    FOREIGN KEY ("voter_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "member_kick_approvals_kick_request_id_voter_id_key"
  ON "member_kick_approvals"("kick_request_id", "voter_id");

CREATE INDEX "member_kick_requests_group_id_status_idx"
  ON "member_kick_requests"("group_id", "status");

CREATE INDEX "member_kick_requests_target_user_id_status_idx"
  ON "member_kick_requests"("target_user_id", "status");
