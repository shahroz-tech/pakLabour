# Pak-Labour — Database Schema & Entity Relationships (PostgreSQL + Prisma + PostGIS)

## 1. Design Principles

- **Single Shared PostgreSQL + PostGIS Database:** Marketplace entities (`User`, `WorkerProfile`, `CustomerProfile`, `Job`, `Bid`, `Project`, `Payment`, `Review`, etc.) are shared between the Flutter mobile backend endpoints and the Next.js Admin Dashboard endpoints.
- **No Duplicated Business Tables:** Administrative features reference marketplace entities via foreign keys (`userId`, `jobId`, `projectId`, `paymentId`, `reviewId`).
- **Geospatial Support:** PostGIS `geography(Point, 4326)` columns (`latitude`/`longitude` synced with PostGIS `locationPoint`) enable proximity matching and privacy-safe city/region aggregations.
- **Soft Deletion & Retention:** Critical entities include `deletedAt` and immutable `AuditLog` / `PaymentAuditLog` records.

---

## 2. Entity Groups

### A. Core Shared Marketplace Entities
- `User`: `id`, `fullName`, `email`, `phone`, `passwordHash`, `accountType` (`CUSTOMER | WORKER | ADMIN`), `status` (`ACTIVE | SUSPENDED | RESTRICTED | DEACTIVATED`), `emailVerified`, `phoneVerified`, `avatarUrl`, `city`, `province`, `address`, `lastLoginAt`, `deletedAt`
- `CustomerProfile`: `id`, `userId` (1:1), `companyName`, `preferredCity`, `totalJobsPosted`, `totalSpentPkr`
- `WorkerProfile`: `id`, `userId` (1:1), `headline`, `bio`, `experienceYears`, `hourlyRatePkr`, `availability` (`AVAILABLE | BUSY | UNAVAILABLE`), `verificationStatus` (`NOT_SUBMITTED | PENDING | UNDER_REVIEW | VERIFIED | REJECTED | EXPIRED`), `averageRating`, `totalReviews`, `completedJobsCount`, `recommendationScore`, `serviceRadiusKm`, `latitude`, `longitude`, `portfolioUrls`
- `Category`: `id`, `name`, `slug`, `description`, `icon`, `parentId` (self-relation subcategories), `sortOrder`, `isActive`
- `Skill`: `id`, `name`, `slug`, `categoryId`, `isActive`; `WorkerSkill` (M:N join with proficiency)
- `Job`: `id`, `customerId`, `categoryId`, `title`, `description`, `budgetPkr`, `estimatedDurationDays`, `urgency` (`LOW | NORMAL | HIGH | URGENT`), `city`, `province`, `address`, `latitude`, `longitude`, `imageUrls`, `status` (`OPEN | IN_PROGRESS | COMPLETED | CANCELLED | CLOSED`), `moderationStatus` (`APPROVED | FLAGGED | HIDDEN | REMOVED`), `startsAt`, `endsAt`; `JobSkill` (M:N)
- `Bid`: `id`, `jobId`, `workerId`, `proposedAmountPkr`, `estimatedDurationDays`, `message`, `attachmentUrls`, `status` (`PENDING | ACCEPTED | REJECTED | WITHDRAWN | EXPIRED`)
- `Project` & `Contract`: `id`, `jobId` (1:1), `acceptedBidId` (1:1), `customerId`, `workerId`, `agreedAmountPkr`, `contractTerms`, `status` (`AWAITING_START | IN_PROGRESS | PENDING_COMPLETION | COMPLETED | CANCELLED | DISPUTED`), `startDate`, `expectedEndDate`, `completedAt`, plus `ProjectUpdate` progress logs
- `Conversation` & `Message`: Job-linked real-time chat between customer and worker, `isRead`, `readAt`
- `Payment` & `Transaction`: `id`, `projectId`, `customerId`, `workerId`, `amountPkr`, `platformFeePkr`, `netWorkerAmountPkr`, `method` (`CASH | JAZZCASH | EASYPAISA | BANK_TRANSFER | CARD`), `provider`, `providerRef`, `idempotencyKey`, `status` (`PENDING | PROCESSING | SUCCEEDED | FAILED | REFUNDED`), `paidAt`, `refundedAt`, plus `PaymentAuditLog`
- `Review` & `SentimentAnalysis`: `id`, `projectId`, `customerId`, `workerId`, `rating`, `comment`, `moderationStatus` (`VISIBLE | FLAGGED | HIDDEN`); `SentimentAnalysis` (`reviewId` 1:1, `label` `POSITIVE | NEGATIVE | NEUTRAL`, `confidence`, `modelVersion`, `status` `PENDING | COMPLETED | FAILED`, `processingTimeMs`, `analyzedAt`)
- `Notification`: `id`, `userId`, `type`, `channel` (`IN_APP | PUSH | EMAIL | SMS`), `title`, `body`, `deliveryStatus` (`QUEUED | SENT | FAILED`), `isRead`, `metadata`
- `Report`: `id`, `reporterId`, `reportedUserId`, `targetType`, `targetId`, `category`, `description`, `priority`, `status` (`OPEN | UNDER_REVIEW | AWAITING_INFO | RESOLVED | REJECTED | ESCALATED`), `assignedAdminId`, `resolutionSummary`

### B. Administrative & Governance Entities
- `Role`, `Permission`, `RolePermission`, `AdminProfile` (links `User` to `Role`, department, `mfaEnabled`, `mfaSecretEncrypted`, `isActive`)
- `AdminInvitation`: `id`, `email`, `roleId`, `tokenHash`, `invitedById`, `expiresAt`, `acceptedAt`
- `AdminSession`: `id`, `userId`, `refreshTokenHash`, `ipAddress`, `userAgent`, `deviceLabel`, `expiresAt`, `lastActivityAt`, `revokedAt`
- `PasswordResetToken` & `LoginAttempt`: failed login & anomaly monitoring
- `WorkerVerification`: `id`, `workerId`, `status`, `documentType`, `documentNumberMasked`, `documentUrls`, `reviewedById`, `rejectionReason`, `submittedAt`, `reviewedAt`, `expiresAt`
- `ModerationRecord`: immutable log for user/worker/job/review/bid moderation actions with `reason`
- `Dispute` & `DisputeNote`: structured investigation workflow for job completion, payment, conduct, or contract disputes
- `SupportTicket`, `TicketMessage`, `TicketAttachment`: 6-state support center with SLA timestamps
- `CmsContent`: announcements, FAQ, help articles, terms, privacy policy, guidelines, maintenance notices (draft/published + version)
- `PlatformSetting` (key/category/valueJson/isSecret), `FeatureFlag` (key/enabled/rolloutConfig), `ScheduledReport`, `BulkNotificationCampaign`
- `AuditLog`: append-only immutable log (`actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, `correlationId`, `ipAddress`, `metadataJson`, `createdAt`)
