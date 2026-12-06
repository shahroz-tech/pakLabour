# Pak-Labour — Security, Testing & Deployment Guide

## 1. Local / Laptop Setup (When Moving to Your Personal Machine)

1. Install **Docker Desktop** (or PostgreSQL 16 + PostGIS + Redis 7 + Python 3.12 + Node.js 22).
2. In `pak-labour/`, copy `.env.example` to `.env` and fill in strong secrets:
   - `POSTGRES_PASSWORD`
   - `JWT_ACCESS_SECRET` (64+ random characters)
   - `JWT_REFRESH_SECRET` (64+ random characters)
   - `INITIAL_SUPER_ADMIN_EMAIL` and `INITIAL_SUPER_ADMIN_PASSWORD` (strong password meeting policy: 10+ chars, upper, lower, digit, special)
3. Start infrastructure and services:
   ```bash
   docker compose up --build -d
   ```
4. Apply Prisma migrations & seed RBAC + Super Admin:
   ```bash
   docker compose exec backend npx prisma migrate deploy
   docker compose exec backend npm run seed:admin
   ```
5. Or run locally without Docker:
   - **Backend:** `cd backend && npm install && npx prisma migrate deploy && npm run seed:admin && npm run dev`
   - **NLP Service:** `cd nlp-service && pip install -r requirements.txt && uvicorn app.main:app --port 8000`
   - **Admin Panel:** `cd admin-panel && npm install && npm run dev`

---

## 2. Security Controls Implemented

- **JWT + Refresh Token Rotation:** Short-lived access JWTs (`15m`) + HTTP-only `paklabour_admin_refresh` cookies hashed with SHA-256 in `AdminSession`. Token replay revokes the entire `tokenFamily`.
- **RBAC Enforcement:** Every `/api/v1/admin/*` route enforces `requireAuth` and `requirePermission(...)` on Express.
- **Anti-Privilege-Escalation:** Non-Super-Admin staff cannot create/edit `super-admin` accounts or assign permissions exceeding their own.
- **Audit Logging & Redaction:** Sensitive actions record append-only `AuditLog` entries with automatic redaction of passwords, tokens, and secrets.
- **Rate Limiting & Headers:** `helmet`, strict `CORS_ORIGINS`, Zod request validation, and `express-rate-limit` on `/auth/*` and `/admin/*`.
- **Financial & Moderation Safeguards:** Cash payment idempotency keys, separate GMV vs. platform fee reporting, honest unconfigured provider status, and immutable customer review content.
