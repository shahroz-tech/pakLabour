# Pak-Labour Web, Mobile & Admin Cross-Platform Consistency Specification

## 1. Unified Architecture

All three client applications communicate exclusively with the **single shared backend (`backend/`)** on port `4000` (`/api/v1` + Socket.IO `/chat`):

- **Web Application (`web-app/`):** React 19 + TypeScript + Vite + Tailwind CSS + TanStack Query + Zustand + Socket.IO Client
- **Mobile Application (`mobile-app/`):** Flutter + Riverpod + GoRouter + Dio + Socket.IO Client
- **Admin Dashboard (`admin-panel/`):** Next.js App Router + TypeScript + TanStack Query + Socket.IO Client
- **Shared Backend (`backend/`):** Node.js + Express + TypeScript + Prisma + Redis/BullMQ + Socket.IO + FastAPI NLP bridge

No client accesses the database directly, and all role permissions, pricing, milestone math, payment verification, commission (5%), and worker wallet releases are enforced server-side.

---

## 2. Shared Status Enums (Web <-> Mobile <-> Admin <-> Backend)

### 2.1 OrderStatus (`Project.orderStatus`)
- `AWAITING_PAYMENT`
- `ACTIVE`
- `IN_PROGRESS`
- `DELIVERED`
- `REVISION_REQUESTED`
- `COMPLETED`
- `DISPUTED`
- `CANCELLED`
- `REFUNDED`

### 2.2 MilestoneStatus (`ProjectMilestone.status`)
- `DRAFT`
- `AWAITING_FUNDING`
- `PAYMENT_PROCESSING`
- `FUNDED`
- `IN_PROGRESS`
- `SUBMITTED`
- `REVISION_REQUESTED`
- `APPROVED`
- `PAYMENT_RELEASED`
- `DISPUTED`
- `REFUNDED`
- `CANCELLED`

### 2.3 BidStatus (`Bid.status`)
- `PENDING` | `ACCEPTED` | `REJECTED` | `WITHDRAWN`

### 2.4 WithdrawalStatus (`WithdrawalRequest.status`)
- `PENDING` | `UNDER_REVIEW` | `APPROVED` | `PROCESSING` | `COMPLETED` | `REJECTED` | `FAILED`

### 2.5 VerificationStatus (`WorkerProfile.verificationStatus`)
- `NOT_SUBMITTED` | `PENDING` | `VERIFIED` | `REJECTED`

---

## 3. Shared REST API Contract (`/api/v1`)

### Authentication & Role Switching
- `POST /api/v1/auth/register` — Registers Customer or Worker (`+92`/`03XXXXXXXXX` normalized). Creates `CustomerProfile` / `WorkerProfile`.
- `POST /api/v1/auth/login` — Email or Pakistani phone + password. Returns `{ user, accessToken, refreshToken }`.
- `POST /api/v1/auth/refresh` — Single-use refresh token rotation.
- `POST /api/v1/auth/logout`, `POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`
- `GET /api/v1/auth/me`, `PATCH /api/v1/auth/me`
- `POST /api/v1/auth/switch-role` — Switches active view (`CUSTOMER` <-> `WORKER`) and provisions missing profile atomically.

### Public & Marketplace Discovery
- `GET /api/v1/categories`, `GET /api/v1/skills`
- `GET /api/v1/workers`, `GET /api/v1/workers/:id` — Returns public fields only (never exposes private street `address` or PII).
- `PATCH /api/v1/workers/me/profile`, `POST /api/v1/workers/me/verification`, `POST /api/v1/workers/:id/save`
- `GET /api/v1/jobs`, `GET /api/v1/jobs/:id`, `GET /api/v1/jobs/my`, `POST /api/v1/jobs`, `PATCH /api/v1/jobs/:id`, `DELETE /api/v1/jobs/:id`, `POST /api/v1/jobs/:id/save`
- `GET /api/v1/recommendations/workers`, `GET /api/v1/recommendations/jobs`

### Proposals, Orders & Central Milestone Lifecycle
- `POST /api/v1/jobs/:jobId/bids` — Validates `SUM(proposedMilestones.amountPkr) == proposedAmountPkr`.
- `GET /api/v1/jobs/:jobId/bids`, `GET /api/v1/bids/my`, `PATCH /api/v1/bids/:bidId`, `POST /api/v1/bids/:bidId/withdraw`, `POST /api/v1/bids/:bidId/reject`
- `POST /api/v1/bids/:bidId/accept` — Atomically rejects competing pending bids, creates `Project` (`orderRef`), `ProjectMilestone[]`, updates job status to `ASSIGNED`.
- `GET /api/v1/orders`, `GET /api/v1/orders/:orderId`
- `POST /api/v1/orders/:orderId/milestones/:milestoneId/start` — Requires `FUNDED` or `REVISION_REQUESTED`.
- `POST /api/v1/orders/:orderId/milestones/:milestoneId/submit` — Records `MilestoneSubmission` notes/photos, transitions to `SUBMITTED`.
- `POST /api/v1/orders/:orderId/milestones/:milestoneId/approve` — Atomically marks `PAYMENT_RELEASED`, deducts 5% fee, credits `WorkerWallet.availableBalancePkr` & `LedgerEntry`.
- `POST /api/v1/orders/:orderId/milestones/:milestoneId/revision` — Enforces `revisionCount < maxRevisions`, records `MilestoneRevision`.
- `POST /api/v1/orders/:orderId/disputes` — Marks order/milestone `DISPUTED` and freezes payout.
- `POST /api/v1/orders/:orderId/reviews` — Prevents duplicates, recalculates worker average rating, triggers non-blocking FastAPI NLP sentiment classification.

### Easypaisa & JazzCash Payments & Worker Payouts
- `POST /api/v1/payments/milestones/:milestoneId/initiate` — Enforces `idempotencyKey`, returns `503 PROVIDER_NOT_CONFIGURED` if merchant env keys are absent.
- `POST /api/v1/payments/webhooks/easypaisa` & `POST /api/v1/payments/webhooks/jazzcash` — HMAC-SHA256 verification before promoting milestone to `FUNDED`.
- `GET /api/v1/payments/:id/verify` — Server-side status verification.
- `GET /api/v1/worker/earnings`, `GET /api/v1/worker/withdrawals`, `POST /api/v1/worker/withdrawals`.

### Real-Time Chat, Notifications & Content
- `GET /api/v1/content/public`, `POST /api/v1/support/tickets`
- `GET /api/v1/conversations`, `POST /api/v1/conversations`, `GET /api/v1/conversations/:id/messages`, `POST /api/v1/conversations/:id/messages`
- `GET /api/v1/notifications`, `POST /api/v1/notifications/:id/read`, `POST /api/v1/notifications/read-all`
- **Socket.IO Namespace (`/chat`):** Authenticates via JWT `handshake.auth.token`, rooms `conversation:<id>`, events `conversation:join`, `message:send`, `message:new`.
