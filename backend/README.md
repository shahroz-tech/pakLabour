# Pak-Labour Shared Backend (`backend`)

Shared Node.js + Express + TypeScript backend API for Pak-Labour (Flutter Mobile App + Next.js Admin Dashboard).

## Stack

- Node.js, Express.js, TypeScript (strict)
- PostgreSQL + PostGIS + Prisma ORM
- Redis + BullMQ
- Socket.IO (`/admin` authenticated namespace)
- JWT access tokens + HTTP-only rotating refresh cookies + optional TOTP MFA
- Swagger/OpenAPI at `/api/docs`

## Setup & Provisioning

1. Configure environment variables (see `../.env.example`).
2. Generate Prisma Client and apply migrations against PostgreSQL + PostGIS:
   ```bash
   npm install
   npx prisma generate
   npx prisma migrate deploy
   ```
3. Seed permissions, 7 built-in roles, and provision initial Super Admin securely:
   ```bash
   INITIAL_SUPER_ADMIN_EMAIL=super@paklabour.pk \
   INITIAL_SUPER_ADMIN_PASSWORD="StrongUniquePassword!2026" \
   npm run seed:admin
   ```

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
