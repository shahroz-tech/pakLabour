# Pak-Labour — Backend API Endpoints Specification (`/api/v1/admin/*`)

All Admin Dashboard endpoints live under `/api/v1/admin`, enforce standard JSON envelopes (`{ success, data, meta?, error? }`), Zod request validation, JWT + session authentication, RBAC permission middleware, rate limiting, and OpenAPI documentation at `/api/docs`.

## 1. Admin Authentication & Profile (`/api/v1/admin/auth`, `/api/v1/admin/profile`)
- `POST /api/v1/admin/auth/login` — Email/password login (+ optional TOTP MFA code), sets HTTP-only refresh cookie + returns access token & user/permissions
- `POST /api/v1/admin/auth/logout` — Revokes active session, clears refresh cookie, logs audit event
- `POST /api/v1/admin/auth/refresh` — Rotates refresh token (`AdminSession`), invalidates reused token chains
- `POST /api/v1/admin/auth/forgot-password` — Generates time-limited password reset token
- `POST /api/v1/admin/auth/reset-password` — Resets password enforcing password policy
- `POST /api/v1/admin/auth/verify-email` — Verifies admin email token
- `GET /api/v1/admin/auth/me` — Returns current admin profile, role, effective permissions
- `GET /api/v1/admin/auth/sessions` — Lists active & historical admin sessions
- `DELETE /api/v1/admin/auth/sessions/:sessionId` — Revokes a specific session
- `POST /api/v1/admin/auth/mfa/setup` & `POST /api/v1/admin/auth/mfa/verify` — Configures/enables TOTP MFA

## 2. Dashboard & Analytics (`/api/v1/admin/dashboard`, `/api/v1/admin/analytics`)
- `GET /api/v1/admin/dashboard/overview` — 16 KPI summary metrics (with honest `status` per metric)
- `GET /api/v1/admin/dashboard/analytics` — Time-series charts (registrations, jobs, bids, payments, sentiment)
- `GET /api/v1/admin/dashboard/activity` — Recent registrations, jobs, bids, payments, verifications, reports, admin actions
- `GET /api/v1/admin/analytics/platform` — Retention, conversion, acceptance, completion, category demand
- `GET /api/v1/admin/analytics/geographic` — Privacy-safe city/province aggregated job & worker demand

## 3. Users, Workers & Customers (`/api/v1/admin/users`, `/workers`, `/customers`)
- `GET /api/v1/admin/users` — Paginated, searchable, filterable user directory
- `GET /api/v1/admin/users/:id` — Full user detail + unified activity timeline + admin notes
- `PATCH /api/v1/admin/users/:id` — Update permitted fields
- `POST /api/v1/admin/users/:id/suspend` / `restrict` / `reactivate` / `flag` — Audited moderation with required reason
- `DELETE /api/v1/admin/users/:id` — Soft-delete according to retention policy
- `GET /api/v1/admin/users/export` — Permission-checked CSV export (logged)
- `GET /api/v1/admin/workers`, `GET /api/v1/admin/workers/:id`
- `GET /api/v1/admin/workers/verifications` — Verification queue & history
- `POST /api/v1/admin/workers/:id/verify` / `reject-verification` — Approve or reject with reason
- `GET /api/v1/admin/customers`, `GET /api/v1/admin/customers/:id`

## 4. Marketplace Operations (`/jobs`, `/categories`, `/skills`, `/bids`, `/projects`, `/contracts`)
- `GET /api/v1/admin/jobs`, `GET /api/v1/admin/jobs/:id`, `POST /api/v1/admin/jobs/:id/moderate`
- `GET/POST /api/v1/admin/categories`, `PATCH/DELETE /api/v1/admin/categories/:id`, `POST /api/v1/admin/categories/import`
- `GET/POST /api/v1/admin/skills`, `PATCH/DELETE /api/v1/admin/skills/:id`, `POST /api/v1/admin/skills/import`
- `GET /api/v1/admin/bids`, `GET /api/v1/admin/bids/:id`, `POST /api/v1/admin/bids/:id/intervene`
- `GET /api/v1/admin/projects`, `GET /api/v1/admin/projects/:id`, `PATCH /api/v1/admin/projects/:id/status`
- `GET /api/v1/admin/contracts`, `GET /api/v1/admin/contracts/:id`

## 5. Finance, Reviews, NLP, Reports & Support
- `GET /api/v1/admin/payments`, `GET /api/v1/admin/payments/:id`, `GET /api/v1/admin/payments/analytics`
- `POST /api/v1/admin/payments/cash`, `POST /api/v1/admin/payments/:id/refund`, `GET /api/v1/admin/payments/export`
- `GET /api/v1/admin/reviews`, `GET /api/v1/admin/reviews/:id`, `POST /api/v1/admin/reviews/:id/moderate`
- `GET /api/v1/admin/nlp/sentiment`, `POST /api/v1/admin/nlp/reprocess/:reviewId`, `GET /api/v1/admin/recommendations/analytics`
- `GET /api/v1/admin/reports`, `GET /api/v1/admin/reports/:id`, `PATCH /api/v1/admin/reports/:id`
- `GET/POST /api/v1/admin/disputes`, `GET/PATCH /api/v1/admin/disputes/:id`, `POST /api/v1/admin/disputes/:id/notes`
- `GET /api/v1/admin/notifications`, `POST /api/v1/admin/notifications/broadcast`
- `GET/POST /api/v1/admin/support/tickets`, `GET/PATCH /api/v1/admin/support/tickets/:id`, `POST /api/v1/admin/support/tickets/:id/replies`
- `GET/POST /api/v1/admin/content`, `PATCH/DELETE /api/v1/admin/content/:id`

## 6. Staff, Roles, Audit, Settings & Health
- `GET/POST /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/:id`, `POST /api/v1/admin/staff/:id/revoke-sessions`
- `GET/POST /api/v1/admin/roles`, `PATCH /api/v1/admin/roles/:id`, `PUT /api/v1/admin/roles/:id/permissions`, `GET /api/v1/admin/permissions`
- `GET /api/v1/admin/audit-logs`, `GET /api/v1/admin/audit-logs/security-alerts`, `GET /api/v1/admin/audit-logs/export`
- `GET/PATCH /api/v1/admin/settings`, `GET/PATCH /api/v1/admin/feature-flags`, `GET/POST /api/v1/admin/maintenance`
- `GET/POST /api/v1/admin/scheduled-reports`, `GET /api/v1/admin/integrations`, `GET /api/v1/admin/health`
