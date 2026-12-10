# 12 — Direct (Peer-to-Peer) Payments & Non-Escrow Milestones

Pak-Labour does **not** collect, hold, or release customer money and does **not**
integrate any payment-gateway merchant API. Customers and workers pay each other
directly (JazzCash, Easypaisa, Raast, bank transfer, or cash). The platform only
records the **user-reported payment lifecycle** and keeps it strictly separate
from the **work lifecycle**.

---

## 1. Principles

- **No escrow, no wallet, no gateway.** The backend never moves funds.
- **Two independent state machines:**
  - *Work status* — where the job/milestone is (in progress → submitted →
    approved / revision requested …).
  - *Payment status* — whether money actually changed hands (unpaid → reported →
    confirmed / disputed).
- **A button press (or a screenshot) is never proof of payment.** Only the
  worker's "Confirm Received" marks a payment `CONFIRMED`.
- **Sensitive data is restricted** — a worker's receiving details are shown only
  to the customer of an **accepted order**.
- **Never ask for PINs/OTPs.** The UI states this explicitly.

### Files

| File | Purpose |
|------|---------|
| `backend/src/modules/mobile/mobile-direct-payments.routes.ts` | Payment-method + report/confirm/dispute endpoints |
| `backend/src/modules/mobile/mobile-orders.routes.ts` | Milestone work flow (submit / approve / revision) + notifications |
| `mobile-app/lib/features/worker/presentation/screens/worker_payment_methods_screen.dart` | Worker "My Payment Details" screen |
| `mobile-app/lib/features/milestones/presentation/screens/order_detail_milestones_screen.dart` | Order screen: submit work, "I've Paid", "Confirm Received" |
| `mobile-app/lib/shared/models/marketplace_models.dart` | `DirectPaymentModel`, `WorkerPaymentMethodModel`, milestone/order payment fields |

---

## 2. Payment statuses

`DirectPaymentStatus` (used by both `DirectPayment.status` and
`ProjectMilestone.paymentStatus` / `Project.paymentStatus`):

| Status | Meaning |
|--------|---------|
| `UNPAID` | Nothing reported yet |
| `PAYMENT_REPORTED` | Customer tapped "I've Paid"; awaiting worker confirmation |
| `CONFIRMED` | Worker confirmed actual receipt (final) |
| `DISPUTED` | Either party flagged the report as disputed |
| `CANCELLED` | Reserved for a cancelled payment |

Work status (`MilestoneStatus`) is tracked separately: `IN_PROGRESS` → `SUBMITTED`
→ `APPROVED` / `REVISION_REQUESTED`, with `DISPUTED` on a dispute. A milestone can
be **approved but unpaid** (work done, money not yet received).

---

## 3. Normal job flow

```
Customer accepts bid  ─►  Order created (paymentStatus = UNPAID)
Worker does the work
Worker submits work   ─►  work status = SUBMITTED   (notifies customer)
Customer reviews
Customer pays directly (JazzCash / Easypaisa / Raast / Bank / Cash)
Customer taps "I've Paid"  ─►  paymentStatus = PAYMENT_REPORTED   (notifies worker)
Worker checks their real account / cash
Worker taps "Confirm Received" ─► paymentStatus = CONFIRMED       (notifies customer)
```

When **all** milestones are `CONFIRMED`, the order is marked `COMPLETED` and the
job closes; otherwise the order-level payment status is recomputed from its
milestones.

**Guards against duplicate / invalid transitions:**

- `POST …/report` is **idempotent** via `idempotencyKey` (unique) — a repeat call
  returns the existing record.
- Reporting is rejected if the milestone is already `CONFIRMED` or already
  `PAYMENT_REPORTED`.
- Confirming is rejected if the payment is already `CONFIRMED`.
- A `CONFIRMED` payment can never be disputed.

---

## 4. Milestones (optional, for larger projects)

Milestones are the normal mechanism in this codebase (every order has at least
one milestone auto-created from the agreed amount), so ordinary small jobs stay
simple while large construction work can be split into steps such as *Foundation
/ Brickwork / Plastering / Finishing*.

Each milestone has: title, description, agreed amount, **work status**,
**payment status**, submission date, and approval date.

```
Worker submits milestone   ─► status SUBMITTED,  submittedAt set
Customer approves          ─► status APPROVED,   approvedAt set   (or:)
Customer requests changes  ─► status REVISION_REQUESTED (counts toward maxRevisions)
… then the direct-payment report/confirm flow above applies per milestone.
```

Payments are **never auto-released** and funds are **never held** — the customer
still pays the worker directly and the worker confirms receipt.

---

## 5. API endpoints (mobile, `requireMobileAuth`, base `/api/v1`)

### Worker payment methods

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/worker/payment-methods` | List the worker's active receiving accounts |
| `POST` | `/worker/payment-methods` | Add one (`JAZZCASH`/`EASYPAISA`/`RAAST`/`BANK_TRANSFER`/`CASH`) |
| `DELETE` | `/worker/payment-methods/:id` | Soft-delete (sets `isActive=false`) |

Body for `POST`:

```json
{
  "method": "BANK_TRANSFER",
  "accountTitle": "Ustad Tariq",
  "accountNumber": "PK36SCBL0000001123456702",
  "bankName": "Standard Chartered",
  "isDefault": true
}
```

`bankName` is required when `method = BANK_TRANSFER`.

### Order payment details & lifecycle

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| `GET` | `/orders/:orderId/payment-methods` | Customer only | Worker's receiving details for an accepted order |
| `GET` | `/orders/:orderId/payments` | Either party | Payment reports for the order |
| `POST` | `/orders/:orderId/payments/report` | Customer only | "I've Paid" → `PAYMENT_REPORTED` |
| `POST` | `/orders/:orderId/payments/:paymentId/confirm` | Assigned worker only | "Confirm Received" → `CONFIRMED` |
| `POST` | `/orders/:orderId/payments/:paymentId/dispute` | Either party | Flag as disputed |

Body for `report`:

```json
{
  "milestoneId": "clx…",         // optional (omit for order-level payment)
  "method": "JAZZCASH",
  "amountPkr": 15000,            // optional; defaults to milestone/order amount
  "note": "Sent from 0300…",
  "idempotencyKey": "cust-cuid-1712345678"
}
```

### Milestone work flow

| Method | Path | Who |
|--------|------|-----|
| `POST` | `/orders/:orderId/milestones/:milestoneId/start` | Worker |
| `POST` | `/orders/:orderId/milestones/:milestoneId/submit` | Worker |
| `POST` | `/orders/:orderId/milestones/:milestoneId/approve` | Customer |
| `POST` | `/orders/:orderId/milestones/:milestoneId/revision` | Customer |

---

## 6. Authorization & privacy

- All endpoints require a valid mobile JWT (`requireMobileAuth`).
- `loadOrderForParty()` asserts the requester is the order's **customer or
  worker** before any read/write; otherwise `403`.
- Worker receiving details (`GET /orders/:orderId/payment-methods`) are returned
  **only to the order customer** (`403` for the worker or any third party).
- Only the **assigned worker** may confirm receipt; only the **order customer**
  may report a payment.
- The UI never asks for, and the backend never stores, wallet PINs, passwords, or
  OTPs.

---

## 7. Database

New in `backend/prisma/schema.prisma`:

- `DirectPaymentStatus` enum — `UNPAID | PAYMENT_REPORTED | CONFIRMED | DISPUTED | CANCELLED`.
- `ProjectMilestone.paymentStatus DirectPaymentStatus @default(UNPAID)`.
- `Project.paymentStatus DirectPaymentStatus @default(UNPAID)`.
- `WorkerPaymentMethod` model (worker receiving accounts).
- `DirectPayment` model (report/confirm lifecycle; unique `idempotencyKey`).

Apply the schema:

```bash
cd backend
npx prisma generate
npx prisma db push        # or: npx prisma migrate deploy
```

Raw SQL equivalent:

```sql
CREATE TYPE "DirectPaymentStatus" AS ENUM
  ('UNPAID','PAYMENT_REPORTED','CONFIRMED','DISPUTED','CANCELLED');

ALTER TABLE "ProjectMilestone"
  ADD COLUMN "paymentStatus" "DirectPaymentStatus" NOT NULL DEFAULT 'UNPAID';
ALTER TABLE "Project"
  ADD COLUMN "paymentStatus" "DirectPaymentStatus" NOT NULL DEFAULT 'UNPAID';

CREATE TABLE "WorkerPaymentMethod" (
  "id" TEXT PRIMARY KEY,
  "workerId" TEXT NOT NULL REFERENCES "WorkerProfile"("id") ON DELETE CASCADE,
  "method" "PaymentMethod" NOT NULL,
  "accountTitle" TEXT NOT NULL,
  "accountNumber" TEXT NOT NULL,
  "bankName" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "WorkerPaymentMethod_workerId_isActive_idx"
  ON "WorkerPaymentMethod"("workerId","isActive");

CREATE TABLE "DirectPayment" (
  "id" TEXT PRIMARY KEY,
  "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE,
  "milestoneId" TEXT REFERENCES "ProjectMilestone"("id"),
  "amountPkr" DECIMAL(12,2) NOT NULL,
  "method" "PaymentMethod" NOT NULL,
  "note" TEXT,
  "status" "DirectPaymentStatus" NOT NULL DEFAULT 'PAYMENT_REPORTED',
  "reportedById" TEXT NOT NULL,
  "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "confirmedById" TEXT,
  "confirmedAt" TIMESTAMP(3),
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "DirectPayment_projectId_createdAt_idx" ON "DirectPayment"("projectId","createdAt");
CREATE INDEX "DirectPayment_milestoneId_idx" ON "DirectPayment"("milestoneId");
```

---

## 8. Simple, labourer-friendly interface

- Worker: **"My Payment Details"** — list of receiving accounts + "Add Payment
  Method"; a banner reads *"Pak-Labour will never ask for your PIN, password or
  OTP."*
- Order screen: plain buttons — **"Submit Completed Work"**, **"Approve Completed
  Work"**, **"Request Changes"**, **"Pay {amount} & Mark as Paid"**, **"Confirm I
  Received Payment"**.
- No financial dashboard, ledger, or escrow vocabulary is shown to users.

---

## 9. Testing results

| Check | Result |
|-------|--------|
| Backend type-check (`npx tsc --noEmit`) | Pass (0 errors) |
| Backend suite (`npx vitest run`) | Pass — 7 files, 41 tests (includes milestone/payment flows) |
| Flutter analyze | Pass — no errors |
| Flutter `flutter test` | Pass — 17 tests (incl. milestone checkout, order detail) |
| Duplicate / invalid transitions | Enforced server-side (idempotencyKey; CONFIRMED/PAYMENT_REPORTED guards) |
| Unauthorized access | Enforced — party check + customer-only payment details |
| Live inter-account P2P flow | **Not executed in CI** — requires two accounts + backend running |

### Remaining limitations

1. Payment is **user-reported only**; there is no bank/gateway verification (by
   design — no merchant credentials).
2. `CANCELLED` status exists in the enum but no cancel action is exposed yet.
3. Legacy gateway-based `MilestoneCheckoutScreen` / `initiateMilestoneFunding`
   endpoints still exist from the earlier escrow model; the current mobile flow
   uses the direct-payment endpoints above.

---

## 10. Quick verification checklist

```bash
cd backend && npx tsc --noEmit && npx vitest run
cd ../mobile-app && flutter analyze --no-pub && flutter test
```

With two accounts: accept a bid → worker opens the order → submits work →
customer approves → customer opens the worker's payment details → pays directly →
taps "I've Paid" → worker taps "Confirm Received" → both see `CONFIRMED`. Verify a
second report for the same milestone is rejected and that a third party gets `403`
on `/orders/:orderId/payment-methods`.
