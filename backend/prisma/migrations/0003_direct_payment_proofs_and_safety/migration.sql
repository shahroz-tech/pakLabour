-- Direct Payment proof/method/dispute tracking, ProposalMilestone deliverables,
-- and BlockedUser for Google Play UGC safety compliance.

ALTER TABLE "ProposalMilestone"
  ADD COLUMN IF NOT EXISTS "deliverables" TEXT;

ALTER TABLE "DirectPayment"
  ADD COLUMN IF NOT EXISTS "paymentMethodId" TEXT,
  ADD COLUMN IF NOT EXISTS "proofFileId" TEXT,
  ADD COLUMN IF NOT EXISTS "proofImageUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "disputeId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DirectPayment_paymentMethodId_fkey'
  ) THEN
    ALTER TABLE "DirectPayment"
      ADD CONSTRAINT "DirectPayment_paymentMethodId_fkey"
      FOREIGN KEY ("paymentMethodId") REFERENCES "WorkerPaymentMethod"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "DirectPayment_status_createdAt_idx"
  ON "DirectPayment"("status", "createdAt");

CREATE TABLE IF NOT EXISTS "BlockedUser" (
  "id" TEXT NOT NULL,
  "blockerId" TEXT NOT NULL,
  "blockedId" TEXT NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BlockedUser_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BlockedUser_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BlockedUser_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "BlockedUser_blockerId_blockedId_key"
  ON "BlockedUser"("blockerId", "blockedId");
CREATE INDEX IF NOT EXISTS "BlockedUser_blockedId_idx"
  ON "BlockedUser"("blockedId");

ALTER TABLE "BlockedUser" ENABLE ROW LEVEL SECURITY;
