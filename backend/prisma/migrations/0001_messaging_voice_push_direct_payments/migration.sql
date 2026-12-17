-- PakLabour Migration 0001: Idempotent messaging, voice messages, multi-device FCM tokens,
-- notification privacy preferences, and enhanced direct payment audit trail.
-- Safe & non-destructive: preserves all existing rows.

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE "MessageType" AS ENUM ('TEXT', 'IMAGE', 'VOICE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "DevicePlatform" AS ENUM ('ANDROID', 'IOS', 'WEB');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. User notification privacy preferences
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "pushEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "messagePreviewOnLockScreen" BOOLEAN NOT NULL DEFAULT false;

-- 3. Message idempotency & voice/delivery fields
ALTER TABLE "Message"
  ADD COLUMN IF NOT EXISTS "clientMessageId" TEXT,
  ADD COLUMN IF NOT EXISTS "messageType" "MessageType" NOT NULL DEFAULT 'TEXT',
  ADD COLUMN IF NOT EXISTS "audioUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "audioFileId" TEXT,
  ADD COLUMN IF NOT EXISTS "audioMimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "audioDurationSec" INTEGER,
  ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Message_conversationId_senderId_clientMessageId_key"
  ON "Message"("conversationId", "senderId", "clientMessageId");

-- 4. Multi-device FCM tokens
CREATE TABLE IF NOT EXISTS "DeviceToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sessionId" TEXT,
  "token" TEXT NOT NULL,
  "platform" "DevicePlatform" NOT NULL DEFAULT 'ANDROID',
  "deviceName" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DeviceToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DeviceToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DeviceToken_token_key" ON "DeviceToken"("token");
CREATE INDEX IF NOT EXISTS "DeviceToken_userId_isActive_idx" ON "DeviceToken"("userId", "isActive");
CREATE INDEX IF NOT EXISTS "DeviceToken_sessionId_idx" ON "DeviceToken"("sessionId");

-- 5. Worker payment method QR & self-declared ownership confirmation
ALTER TABLE "WorkerPaymentMethod"
  ADD COLUMN IF NOT EXISTS "qrImageUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "ownershipConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "ownershipConfirmedAt" TIMESTAMP(3);

-- 6. DirectPayment enhancements & audit trail
ALTER TABLE "DirectPayment"
  ADD COLUMN IF NOT EXISTS "transactionRef" TEXT,
  ADD COLUMN IF NOT EXISTS "confirmationMethod" TEXT,
  ADD COLUMN IF NOT EXISTS "disputeReason" TEXT,
  ADD COLUMN IF NOT EXISTS "disputedById" TEXT,
  ADD COLUMN IF NOT EXISTS "disputedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledById" TEXT,
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "DirectPaymentAuditLog" (
  "id" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "actorRole" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT NOT NULL,
  "note" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DirectPaymentAuditLog_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DirectPaymentAuditLog_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "DirectPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "DirectPaymentAuditLog_paymentId_createdAt_idx"
  ON "DirectPaymentAuditLog"("paymentId", "createdAt");

