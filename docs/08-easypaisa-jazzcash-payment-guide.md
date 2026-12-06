# Pak-Labour Payment Integration Guide: Easypaisa & JazzCash (PKR)

## 1. Architecture Overview & Non-Escrow Accounting Model

Pak-Labour tracks all marketplace orders, milestone funding, platform commission deductions (5%), and worker payout requests inside the shared PostgreSQL database (`backend/prisma/schema.prisma`) via:

- `Payment` — individual milestone funding attempts (`EASYPAISA` / `JAZZCASH`), idempotency keys, and external transaction references (`gatewayRef`).
- `ProjectMilestone` — per-milestone status machine (`AWAITING_FUNDING` → `PAYMENT_PROCESSING` → `FUNDED` → `IN_PROGRESS` → `SUBMITTED` → `PAYMENT_RELEASED` / `REVISION_REQUESTED` / `DISPUTED`).
- `WorkerWallet` — separates `pendingEarningsPkr` (unreleased funded milestones) from `availableBalancePkr` (approved net earnings eligible for payout).
- `LedgerEntry` — immutable double-entry-style credit/debit audit records (`MILESTONE_RELEASE`, `PLATFORM_FEE`, `WITHDRAWAL_DEBIT`, `REFUND_DEBIT`).
- `WithdrawalRequest` — worker payout requests (`EASYPAISA` / `JAZZCASH`) validated atomically against `availableBalancePkr` and processed through corporate payout reconciliation.

> **Compliance Notice:** Pak-Labour records customer payments and worker payout liabilities via a **Platform Ledger & Approved Disbursement Architecture**. Customer funds settle into Pak-Labour's registered merchant collection account through SBP-licensed Electronic Money Institutions / Payment Aggregators (Easypaisa / JazzCash); Pak-Labour does **not** claim to operate as a regulated bank or statutory escrow custodian.

---

## 2. Security & Honest Behavior Rules

1. **Merchant secrets remain strictly server-side.** Never place `EASYPAISA_HASH_KEY`, `JAZZCASH_PASSWORD`, or `JAZZCASH_INTEGRITY_SALT` inside `mobile-app/` or `admin-panel/`.
2. **If credentials are absent in `backend/.env`**, `easypaisa-jazzcash.service.ts` returns HTTP `503 PROVIDER_NOT_CONFIGURED`. The Flutter app and backend never fake payment completion.
3. **HMAC-SHA256 Signatures & Webhook Verification:** Outbound hosted-checkout payloads are signed server-side, and inbound IPN/webhook callbacks verify HMAC-SHA256 signatures using constant-time comparison before promoting a milestone from `PAYMENT_PROCESSING` to `FUNDED`.
4. **Idempotency Protection:** Both milestone funding (`POST /api/v1/milestones/:milestoneId/pay`) and withdrawals (`POST /api/v1/worker/withdrawals`) enforce client-supplied `idempotencyKey` uniqueness to prevent duplicate charges or double payouts on unstable mobile connections.

---

## 3. Required Backend Environment Variables

Add these variables to your root/backend `.env` file (also listed in `.env.example`):

```env
# Easypaisa Merchant Configuration
EASYPAISA_STORE_ID=
EASYPAISA_HASH_KEY=
EASYPAISA_SANDBOX=true

# JazzCash Merchant Configuration
JAZZCASH_MERCHANT_ID=
JAZZCASH_PASSWORD=
JAZZCASH_INTEGRITY_SALT=
JAZZCASH_SANDBOX=true
```

---

## 4. Merchant Onboarding Checklist

### 4.1 Easypaisa (Telenor Microfinance Bank / Easypaisa Merchant Portal)
1. Register a business/merchant account via the Easypaisa Merchant Portal (`easypaisa.com.pk/business`).
2. Submit SECP/NTN/CNIC/bank settlement documentation required for corporate onboarding.
3. Obtain **Sandbox `Store ID` and `Hash Key`** from the merchant developer console.
4. Configure the **IPN / Callback Webhook URL** to point to your HTTPS backend:
   `https://<your-api-domain>/api/v1/payments/webhooks/easypaisa`
5. Verify sandbox checkout using `EASYPAISA_SANDBOX=true` before requesting production credentials (`EASYPAISA_SANDBOX=false`).

### 4.2 JazzCash (JazzCash Merchant / Sandbox Developer Portal)
1. Register on the JazzCash Developer Sandbox (`sandbox.jazzcash.com.pk`) and request corporate merchant approval for Hosted Checkout / Mobile Account APIs and Corporate Disbursements.
2. Retrieve **Merchant ID (`pp_MerchantID`)**, **Password (`pp_Password`)**, and **Integrity Salt**.
3. Register your Return/IPN URL in the JazzCash portal:
   `https://<your-api-domain>/api/v1/payments/webhooks/jazzcash`
4. Keep `JAZZCASH_SANDBOX=true` during QA testing and switch to `JAZZCASH_SANDBOX=false` only after JazzCash signs off on UAT test cases.

---

## 5. End-to-End Mobile Payment & Payout Lifecycle

1. **Proposal Acceptance:** Customer accepts worker's proposal (`POST /api/v1/bids/:bidId/accept`), creating a `Project` + ordered `ProjectMilestone` rows in `AWAITING_FUNDING`.
2. **Customer Funds Next Milestone:** Flutter (`MilestoneCheckoutScreen`) lets the customer pick `EASYPAISA` or `JAZZCASH`, generates a UUID `idempotencyKey`, and calls `POST /api/v1/milestones/:milestoneId/pay`.
3. **Gateway Redirect / Prompt:** Backend returns the signed gateway payload / `checkoutUrl`. The customer authorizes payment in the external Easypaisa/JazzCash flow, and taps **Verify Payment Status** (`GET /api/v1/payments/:paymentId/verify`) or receives real-time updates once webhook arrives (`POST /api/v1/payments/webhooks/:provider`).
4. **Work Execution & Approval:** Once `FUNDED`, the worker starts and submits work (`notes` + site photos). When the customer taps **Approve Completed Work**, `POST /api/v1/orders/:orderId/milestones/:milestoneId/approve` atomically:
   - Marks the milestone `PAYMENT_RELEASED`.
   - Deducts 5% platform fee (`PLATFORM_FEE`) and credits net 95% (`MILESTONE_RELEASE`) into `WorkerWallet.availableBalancePkr`.
5. **Worker Withdrawal:** In `WorkerEarningsScreen`, the worker requests a payout (`POST /api/v1/worker/withdrawals`). Backend checks `availableBalancePkr >= amountPkr` inside a Prisma transaction, debits `availableBalancePkr`, creates a `WithdrawalRequest` (`PENDING`), and records a `WITHDRAWAL_DEBIT` ledger row. Admins/finance staff review and mark disbursements completed via Admin Dashboard (`/payments` & `/transactions`).

---

## 6. Testing Strategy (Without Live Merchant Secrets)

- **Backend Integration Tests (`backend/tests/mobile-milestones-payments.test.ts`):**
  - Verifies HMAC-SHA256 webhook verification.
  - Verifies fail-closed `503 PROVIDER_NOT_CONFIGURED` when merchant secrets are blank.
  - Verifies withdrawal negative-balance protection and atomic ledger checks.
- **Flutter Tests (`mobile-app/test/widget_test.dart`, `mobile-app/integration_test/app_flow_test.dart`):**
  - Verifies error banner display on unconfigured gateways (`503`) and successful `PENDING` → `FUNDED` → released wallet balance UI states using mocked gateway responses.
