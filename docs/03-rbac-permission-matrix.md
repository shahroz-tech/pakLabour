# Pak-Labour — RBAC & Permission Matrix

## 1. Built-In Administrative Roles

1. **Super Admin (`SUPER_ADMIN`)** — Full system governance, custom role/permission management, staff lifecycle, security settings, feature flags, maintenance mode.
2. **Admin (`ADMIN`)** — Platform operations, user/worker/job/review moderation, staff onboarding (cannot modify `SUPER_ADMIN` or elevate own privileges).
3. **Operations Manager (`OPERATIONS_MANAGER`)** — Marketplace operations: worker verifications, jobs, categories/skills, bids monitoring, projects/contracts, disputes.
4. **Customer Support Agent (`SUPPORT_AGENT`)** — Support tickets, user/worker/customer read-only inspection, report triage, basic notifications.
5. **Content Moderator (`CONTENT_MODERATOR`)** — Job moderation, review moderation, reports, CMS announcements/FAQs/policies.
6. **Finance Manager (`FINANCE_MANAGER`)** — Payments, transactions, cash recording, refunds, financial exports, dispute payment context.
7. **Analyst (`ANALYST`)** — Read-only access to executive dashboard, analytics, geographic analytics, NLP insights, recommendation metrics, and non-PII analytical exports.

Super Admins may also create **custom roles** and assign any subset of permissions dynamically via `POST /api/v1/admin/roles` and `PUT /api/v1/admin/roles/:id/permissions`.

---

## 2. Granular Permission Catalog

| Domain | Permissions |
| :--- | :--- |
| **Dashboard & Analytics** | `dashboard.view`, `analytics.view`, `analytics.export`, `recommendations.view`, `nlp.view`, `nlp.reprocess` |
| **Users** | `users.view`, `users.create`, `users.update`, `users.suspend`, `users.delete`, `users.export` |
| **Workers & Customers** | `workers.view`, `workers.verify`, `workers.moderate`, `customers.view`, `customers.moderate` |
| **Jobs, Categories & Skills** | `jobs.view`, `jobs.moderate`, `categories.view`, `categories.manage`, `skills.view`, `skills.manage` |
| **Bids, Projects & Contracts** | `bids.view`, `bids.intervene`, `projects.view`, `projects.manage`, `contracts.view` |
| **Finance** | `payments.view`, `payments.manage`, `payments.refund`, `payments.export` |
| **Trust & Safety** | `reviews.view`, `reviews.moderate`, `reports.view`, `reports.manage`, `disputes.view`, `disputes.manage` |
| **Comms & Support** | `notifications.view`, `notifications.send`, `support.view`, `support.manage`, `content.view`, `content.manage` |
| **Administration** | `staff.view`, `staff.manage`, `roles.view`, `roles.manage`, `permissions.view`, `audit_logs.view`, `audit_logs.export`, `settings.view`, `settings.manage`, `integrations.view`, `integrations.manage`, `system_health.view`, `feature_flags.manage` |

---

## 3. Role-Permission Matrix

Legend: `✓` = Granted, `—` = Denied

| Permission Group | SUPER_ADMIN | ADMIN | OPERATIONS_MANAGER | SUPPORT_AGENT | CONTENT_MODERATOR | FINANCE_MANAGER | ANALYST |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `dashboard.view`, `analytics.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `analytics.export` | ✓ | ✓ | ✓ | — | — | ✓ | ✓ |
| `users.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `users.update`, `users.suspend` | ✓ | ✓ | ✓ | — | — | — | — |
| `users.create`, `users.delete`, `users.export` | ✓ | ✓ | — | — | — | — | — |
| `workers.view`, `customers.view` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `workers.verify`, `workers.moderate`, `customers.moderate` | ✓ | ✓ | ✓ | — | — | — | — |
| `jobs.view` | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| `jobs.moderate` | ✓ | ✓ | ✓ | — | ✓ | — | — |
| `categories.*`, `skills.*` | ✓ | ✓ | ✓ | — | — | — | — |
| `bids.view`, `projects.view`, `contracts.view` | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ |
| `bids.intervene`, `projects.manage` | ✓ | ✓ | ✓ | — | — | — | — |
| `payments.view` | ✓ | ✓ | — | — | — | ✓ | — |
| `payments.manage`, `payments.refund`, `payments.export` | ✓ | — | — | — | — | ✓ | — |
| `reviews.view` | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| `reviews.moderate` | ✓ | ✓ | — | — | ✓ | — | — |
| `reports.view`, `disputes.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `reports.manage` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `disputes.manage` | ✓ | ✓ | ✓ | — | — | ✓ | — |
| `nlp.view`, `recommendations.view` | ✓ | ✓ | ✓ | — | ✓ | — | ✓ |
| `nlp.reprocess` | ✓ | ✓ | — | — | — | — | — |
| `notifications.view`, `support.view` | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `notifications.send` | ✓ | ✓ | ✓ | — | — | — | — |
| `support.manage` | ✓ | ✓ | — | ✓ | — | — | — |
| `content.view`, `content.manage` | ✓ | ✓ | — | — | ✓ | — | — |
| `staff.view`, `staff.manage` | ✓ | ✓ (non-super) | — | — | — | — | — |
| `roles.view`, `permissions.view` | ✓ | ✓ | — | — | — | — | — |
| `roles.manage` | ✓ | — | — | — | — | — | — |
| `audit_logs.view`, `audit_logs.export` | ✓ | ✓ (view) | — | — | — | — | — |
| `settings.view`, `integrations.view`, `system_health.view` | ✓ | ✓ | ✓ (health) | — | — | — | — |
| `settings.manage`, `integrations.manage`, `feature_flags.manage` | ✓ | — | — | — | — | — | — |

---

## 4. Security Enforcement Rules

1. **Zero trust on client claims:** Frontend permission helpers (`hasPermission`) only control navigation visibility and button state. Every Express endpoint enforces `requireAuth` + `requirePermission('...')`.
2. **Active session & user status check:** JWT verification checks `AdminSession.revokedAt === null`, `AdminSession.expiresAt > now`, and `User.status === 'ACTIVE'`.
3. **Anti-privilege-escalation:**
   - Non-`SUPER_ADMIN` staff cannot assign or edit `SUPER_ADMIN` accounts or roles.
   - No staff member can assign a permission they do not hold, nor elevate their own role.
4. **Immutable audit trail:** Every login, failed login, role change, permission update, staff invite, suspension, verification decision, moderation action, payment refund, and settings mutation writes an append-only `AuditLog` record.
