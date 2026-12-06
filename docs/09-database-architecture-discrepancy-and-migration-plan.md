# Database Architecture Discrepancy & Migration Plan (PostgreSQL -> MongoDB)

## 1. Executive Summary & Architectural Decision

During Phase 1 inspection of the **Pak-Labour** repository:

- **Target architecture in the MERN Web & FYP specification:** MongoDB + Mongoose as the single shared system of record for the Web Application (`web-app/`), Flutter Mobile App (`mobile-app/`), and Admin Dashboard (`admin-panel/`).
- **Existing implemented system of record in `backend/`:** **PostgreSQL 16 + PostGIS + Prisma ORM (`backend/prisma/schema.prisma`)**, actively backing:
  - All 36 Next.js Admin Dashboard routes (`/api/v1/admin/*`)
  - All shared Mobile/Web REST APIs (`/api/v1/*`)
  - Socket.IO real-time messaging (`/chat`)
  - Financial ledger tables (`Payment`, `WorkerWallet`, `LedgerEntry`, `WithdrawalRequest`), milestone workflows (`Project`, `ProjectMilestone`, `MilestoneSubmission`, `MilestoneRevision`), and RBAC/audit models.

In strict compliance with the repository rule:
> *"If the existing backend has already been implemented with PostgreSQL, inspect the current state first. Do not perform a destructive database replacement or silently introduce MongoDB alongside it. Document the discrepancy, migration requirements, data preservation strategy and recommended migration plan before changing the existing architecture."*

**Decision for this phase:**
1. **`web-app/` reuses the existing shared `backend/` API and single PostgreSQL database.** No second database (MongoDB alongside PostgreSQL) was introduced, avoiding split-brain user accounts, orders, or payment ledgers.
2. All business rules, enums, financial arithmetic, milestone transitions, and authorization checks remain centralized in `backend/`, guaranteeing immediate consistency across `web-app/`, `mobile-app/`, and `admin-panel/`.

---

## 2. Discrepancy Analysis

| Area | Current Implementation (`backend/`) | Target MERN / FYP Architecture | Impact & Notes |
|---|---|---|---|
| **Database Engine** | PostgreSQL 16 + PostGIS | MongoDB 7+ (Replica Set) | Replica set is **mandatory** in MongoDB for multi-document ACID transactions on wallet & milestone release. |
| **ORM / ODM** | Prisma Client v6 (`prisma/schema.prisma`) | Mongoose 8 ODM | All backend services/controllers query Prisma (`prisma.$transaction(...)`). |
| **Monetary Precision** | `Decimal(12, 2)` | BSON `Decimal128` (or integer paisa) | Prevents floating-point rounding drift in PKR milestone splits and 5% fees. |
| **Geospatial Discovery** | `latitude`/`longitude` + Haversine & PostGIS | GeoJSON `{ type: "Point", coordinates: [lng, lat] }` + `2dsphere` index | Requires normalizing coordinate order `[lng, lat]` during ETL. |
| **Financial Safety** | Relational foreign keys + unique constraints (`idempotencyKey`, `orderRef`) | MongoDB unique indexes + Mongoose session transactions | Equivalent uniqueness and atomic ledger updates must be preserved. |

---

## 3. Data Preservation Strategy (Zero Data Loss)

Before any cutover from PostgreSQL to MongoDB:

1. **Snapshot & Logical Export:** Take a timestamped `pg_dump --format=custom` backup and record row counts + financial checksums (`SUM(agreedAmountPkr)`, `SUM(availableBalancePkr)`, `SUM(pendingEarningsPkr)`, `SUM(amountPkr)` per payment/withdrawal status).
2. **Idempotent ETL Mapping:** Map Prisma CUIDs (`id`) cleanly into deterministic string `legacyId` / `_id` fields (preserving cross-references across `User`, `CustomerProfile`, `WorkerProfile`, `Job`, `Bid`, `Project`, `ProjectMilestone`, `Payment`, `WorkerWallet`, `LedgerEntry`, `WithdrawalRequest`, `Review`, `Dispute`, `Conversation`, `Message`, `Notification`, `AuditLog`).
3. **Invariant Verification Script:** Verify after ETL that:
   - Total users, workers, jobs, bids, orders, milestones match 1:1.
   - `SUM(milestones.amountPkr)` == `project.agreedAmountPkr` for every order.
   - Every worker's `availableBalancePkr` matches `SUM(MILESTONE_RELEASE credits) - SUM(WITHDRAWAL_DEBIT debits)`.

---

## 4. Recommended Phased Migration Plan (Post-Approval)

### Stage A — Repository & Service Abstraction (`backend/src/repositories/`)
1. Extract Prisma queries from route handlers into cleanly typed repository interfaces (`AuthRepo`, `MarketplaceRepo`, `OrderMilestoneRepo`, `PaymentLedgerRepo`, `AdminRepo`) without changing API contracts (`/api/v1/*`).
2. Keep frontend (`web-app/`, `mobile-app/`, `admin-panel/`) completely decoupled from DB implementation details—no frontend changes required.

### Stage B — MongoDB + Mongoose Shadow Implementation & Replica Set
1. Provision MongoDB 7+ single-node or 3-node Replica Set (enabling `session.withTransaction(...)`).
2. Define equivalent Mongoose schemas using `Schema.Types.Decimal128`, `2dsphere` geospatial indexes on `WorkerProfile` and `Job`, and unique compound indexes (`idempotencyKey`, `orderRef`, `workerUserId+jobId`).
3. Implement `Mongoose*Repo` adapters behind the same repository interfaces and run the complete backend Vitest suite (RBAC, milestones, Easypaisa/JazzCash HMAC webhooks, ledger releases, negative-balance checks) against MongoDB Memory Server / Replica Set.

### Stage C — Controlled Cutover
1. Put API into short read-only maintenance window.
2. Run deterministic PostgreSQL -> MongoDB ETL + checksum verification script.
3. Flip `DB_DRIVER=mongodb` in backend configuration and smoke-test `web-app/`, `mobile-app/`, and `admin-panel/`.
4. Retain encrypted read-only PostgreSQL archive snapshot for 30 days rollback safety before decommissioning PostgreSQL container.
