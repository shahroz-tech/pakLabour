# Pak-Labour — Architecture, Feature List & Navigation Structure

## 1. Monorepo Architecture

```
pak-labour/
├── mobile-app/                 # Flutter Android & iOS app boundary (customers & workers)
├── backend/                    # Shared Node.js + Express + TypeScript API, Prisma, Socket.IO, BullMQ
├── nlp-service/                # Python FastAPI NLP sentiment & explainable worker scoring service
├── admin-panel/                # Next.js App Router Admin Dashboard (TypeScript strict + shadcn/ui)
├── docs/                       # Architecture, RBAC, DB, API, Roadmap & Security docs
├── docker-compose.yml          # PostgreSQL+PostGIS, Redis, Backend, NLP Service, Admin Panel
└── .github/workflows/ci.yml    # Lint, typecheck, test, and build verification pipeline
```

### System Topology

```mermaid
flowchart LR
  Mobile["Flutter Mobile App\n(Customers & Workers)"] -->|"HTTPS REST + Socket.IO"| API["Node.js / Express / TS\nShared Backend API\n(/api/v1 & /api/v1/admin)"]
  Admin["Next.js Admin Panel\n(App Router + TanStack Query)"] -->|"HTTPS REST + Socket.IO"| API
  API -->|"Prisma ORM + PostGIS"| PG[("PostgreSQL 16 + PostGIS\nSingle Shared Database")]
  API -->|"Cache & BullMQ Queues"| Redis[("Redis 7")]
  API -->|"HTTP JSON"| NLP["Python FastAPI\nNLP Sentiment Service"]
  API -->|"Webhooks / SDKs"| Ext["External Providers\n(FCM, SMTP/SMS, S3, Maps, Payments)"]
```

### Architectural Rules Enforced
1. **Single source of truth:** `admin-panel/` never accesses PostgreSQL directly; all reads/writes go through `/api/v1/admin/*`.
2. **Backend-enforced security:** Every admin route validates JWT + active session + RBAC permission on the Express backend.
3. **Honest data representation:** Zero values are explicitly distinguished from failed/unavailable metrics (`status: "ok" | "unavailable"`), and unconfigured payment/notification providers report `"not_configured"`.
4. **Feature-first frontend modularity:** UI primitives live in `components/`, domain views/hooks/schemas live in `features/`, and typed HTTP clients live in `lib/api/`.

---

## 2. Complete Admin Dashboard Feature List

1. **Admin Authentication & Session Security:** Login, logout, forgot/reset password, email verification, refresh token rotation, active session list & revocation, optional TOTP MFA, login history, failed-login monitoring.
2. **Executive Dashboard:** 16 live KPI summary cards, interactive Recharts time-series & distribution charts, 10 operational widgets, date-range selector, refresh, CSV/JSON summary export.
3. **Platform Analytics & Geographic Intelligence:** Acquisition, retention, active users, conversion/acceptance/completion rates, category & city/region aggregated heatmaps (privacy-safe).
4. **User Management:** Search, sort, filter, paginate, CSV export, profile detail + unified activity timeline, suspend/restrict/reactivate/flag with mandatory reason & audit trail.
5. **Worker Management & Verification:** Worker catalog, skill/experience/portfolio inspection, 6-state verification (`NOT_SUBMITTED`, `PENDING`, `UNDER_REVIEW`, `VERIFIED`, `REJECTED`, `EXPIRED`), document review, approval/rejection/resubmission history.
6. **Customer Management:** Customer listing, job/bid/review/payment/report history, permitted edits, moderation actions.
7. **Job Management & Moderation:** Full job inspection, media gallery, bids list, flag/hide/remove/restore/close moderation with immutable history.
8. **Categories & Skills Management:** Dynamic CRUD, hierarchy/subcategories, skill-to-category mapping, sort ordering, visibility toggles, safe deactivation (preventing destructive orphan deletes), validated CSV import.
9. **Bidding Monitoring:** Read-focused monitoring of all bids, bid status history, and audited exceptional intervention only for authorized staff.
10. **Project & Contract Management:** Lifecycle tracking (`AWAITING_START`, `IN_PROGRESS`, `PENDING_COMPLETION`, `COMPLETED`, `CANCELLED`, `DISPUTED`), contract view, progress updates, overdue alerts, authorized message inspection.
11. **Payments & Transactions:** GMV vs. platform fee separation, cash vs. online breakdown, transaction detail, cash payment recording, provider webhook verification, idempotent refunds, CSV/XLSX export.
12. **Reviews, Ratings & Moderation:** Review listing, sentiment/rating filters, suspicious pattern flags, hide/restore with reason (never silently editing user text/score).
13. **NLP Sentiment & Recommendation Analytics:** FastAPI NLP status, model version, confidence scores, reprocessing queue, human-in-the-loop review, transparent rule-based recommendation weight breakdown.
14. **Reports & Dispute Resolution Center:** 6-state report lifecycle, assignment, escalation, internal notes, evidence links, structured dispute case management.
15. **Notifications & Bulk Announcements:** Delivery history, template review, BullMQ queued announcements with confirmation modal & preference filtering.
16. **Customer Support Tickets:** 6-state ticket workflow, assignment, priority, internal notes, replies, attachment validation, response-time SLA metrics.
17. **Content Management (CMS):** Draft/publish/history for FAQs, Help articles, Terms, Privacy Policy, Community Guidelines, Maintenance Notices.
18. **Staff, Roles & Permissions:** Staff invitation/creation, 7 built-in roles + custom roles, anti-privilege-escalation checks, session revocation.
19. **Audit Logs & Security Monitoring:** Immutable append-only audit log with sensitive-field redaction, search/export, failed login & rate-limit anomaly alerts.
20. **System Settings, Feature Flags, Maintenance Mode & Health:** General, marketplace, notification, security, and integration status (secrets masked), backend-enforced feature flags, scheduled maintenance mode, live dependency health check.

---

## 3. Sidebar Navigation Structure (Permission-Gated)

| Section | Menu Item | Route | Required Permission |
| :--- | :--- | :--- | :--- |
| **OVERVIEW** | Dashboard | `/dashboard` | `dashboard.view` |
| | Analytics | `/analytics` | `analytics.view` |
| **MARKETPLACE** | Users | `/users` | `users.view` |
| | Workers | `/workers` | `workers.view` |
| | Customers | `/customers` | `customers.view` |
| | Jobs | `/jobs` | `jobs.view` |
| | Categories | `/categories` | `categories.view` |
| | Skills | `/skills` | `skills.view` |
| | Bids | `/bids` | `bids.view` |
| | Projects | `/projects` | `projects.view` |
| | Contracts | `/contracts` | `contracts.view` |
| **FINANCE** | Payments | `/payments` | `payments.view` |
| | Transactions | `/transactions` | `payments.view` |
| **TRUST & SAFETY** | Reviews | `/reviews` | `reviews.view` |
| | Reports | `/reports` | `reports.view` |
| | Disputes | `/disputes` | `disputes.view` |
| **INTELLIGENCE** | Recommendations | `/recommendations` | `recommendations.view` |
| | Sentiment Analysis | `/sentiment-analysis` | `nlp.view` |
| | Geographic Analytics | `/analytics/geographic` | `analytics.view` |
| **COMMUNICATION** | Notifications | `/notifications` | `notifications.view` |
| | Support Tickets | `/support` | `support.view` |
| | CMS / Content | `/content` | `content.view` |
| **ADMINISTRATION** | Staff | `/staff` | `staff.view` |
| | Roles & Permissions | `/roles` | `roles.view` |
| | Audit Logs | `/audit-logs` | `audit_logs.view` |
| | System Health | `/system-health` | `system_health.view` |
| | Integrations | `/integrations` | `integrations.view` |
| | System Settings | `/system-settings` | `settings.view` |
| **ACCOUNT** | My Profile & Sessions | `/profile` | Authenticated Admin |

---

## 4. Application Folder Structure (`admin-panel/src` & `backend/src`)

### `admin-panel/src/`
- `app/(auth)/` — `login/`, `forgot-password/`, `reset-password/`, `verify/`
- `app/(dashboard)/` — protected shell wrapping all management routes
- `components/` — `ui/` (shadcn/ui), `layout/` (Sidebar, Topbar, Breadcrumbs, Shell), `navigation/`, `data-table/`, `charts/`, `forms/`, `dialogs/`, `filters/`, `feedback/`
- `features/` — `authentication/`, `dashboard/`, `analytics/`, `users/`, `workers/`, `customers/`, `jobs/`, `bidding/`, `projects/`, `payments/`, `reviews/`, `moderation/`, `recommendations/`, `notifications/`, `support/`, `administration/`
- `hooks/`, `lib/` (`api/`, `auth/`, `permissions/`, `validation/`, `utils/`, `constants/`), `services/`, `stores/`, `types/`, `config/`

### `backend/src/`
- `config/` — `env.ts`, `prisma.ts`, `redis.ts`, `swagger.ts`, `logger.ts`
- `middleware/` — `auth.ts`, `rbac.ts`, `validate.ts`, `rateLimiter.ts`, `errorHandler.ts`, `requestId.ts`, `maintenance.ts`
- `modules/` — `admin-auth/`, `staff/`, `roles/`, `dashboard/`, `analytics/`, `users/`, `workers/`, `customers/`, `jobs/`, `categories/`, `skills/`, `bids/`, `projects/`, `payments/`, `reviews/`, `nlp/`, `reports/`, `disputes/`, `notifications/`, `support/`, `content/`, `audit-logs/`, `settings/`, `health/`
- `queues/` — BullMQ queues (exports, notifications, scheduled reports, NLP reprocessing)
- `sockets/` — Socket.IO real-time namespaces & admin event emitter
