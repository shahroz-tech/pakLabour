# Pak-Labour Web Application (`web-app`)

Responsive web marketplace for **Pak-Labour**, connecting homeowners and builders (**Customers**) with skilled construction tradespeople (**Workers** & **Contractors**) across Pakistan.

Built with **React 19 + TypeScript + Vite + Tailwind CSS + Radix UI + TanStack Query + Zustand + React Hook Form + Zod + Axios + Socket.IO Client + Recharts + i18next**, integrating directly with the shared Pak-Labour backend (`../backend`).

---

## 1. Architecture & Synchronized Clients

- **Shared Backend (`../backend`):** Single REST + Socket.IO server (`/api/v1/*` and `/chat`) enforcing auth, RBAC, job/bid permissions, milestone transitions, 5% commission math, and Easypaisa/JazzCash HMAC payment verification.
- **Database Note:** See [docs/09-database-architecture-discrepancy-and-migration-plan.md](../docs/09-database-architecture-discrepancy-and-migration-plan.md) for the documented PostgreSQL -> MongoDB architectural discrepancy & non-destructive migration plan.
- **Web / Mobile Consistency:** See [docs/WEB_MOBILE_API_CONSISTENCY.md](../docs/WEB_MOBILE_API_CONSISTENCY.md).
- **Easypaisa & JazzCash Merchant Setup:** See [docs/08-easypaisa-jazzcash-payment-guide.md](../docs/08-easypaisa-jazzcash-payment-guide.md).

---

## 2. Features Implemented

- **Public Website:** Landing page with live category & featured-worker queries, Browse Workers, Worker Profile, Browse Jobs, Job Details, About, How It Works, Categories, FAQ/Help, Contact Support, Terms, and Privacy.
- **Auth & Role Switching:** Registration (with Pakistani `+92`/`03XXXXXXXXX` phone validation), Login, Forgot/Reset Password, automatic JWT refresh via Axios interceptor, and single-account role switching (`Customer <-> Worker`).
- **Customer Portal:** 6-step Job Posting Wizard (Save Draft or Publish), My Jobs & Projects management, Side-by-Side Bid & Milestone Comparison, Accept/Decline Bids, Active Milestone Funding & Approval, Revisions, Disputes, and Reviews.
- **Worker Portal:** Matched Jobs recommendations (`GET /recommendations/jobs`), Multi-milestone Proposal builder (`SUM(milestones) == total price`), My Bids management (withdraw pending), Active Orders, Start/Submit Work, Earnings ledger + Recharts summary, and Easypaisa/JazzCash Withdrawals.
- **Real-Time & Accessibility:** Socket.IO `/chat` real-time messaging, notification center, GPS-assisted discovery with manual Pakistani city fallback, and instant English (`en`) <-> Urdu RTL (`ur`) language toggle.

---

## 3. Requirements & Installation

- Node.js `>= 20`
- Running shared Pak-Labour backend on `http://localhost:4000` (see `../backend`)

```bash
cd web-app
cp .env.example .env
npm install
```

---

## 4. Environment Configuration (`.env`)

```env
VITE_API_URL=http://localhost:4000/api/v1
VITE_SOCKET_URL=http://localhost:4000
VITE_APP_NAME=Pak-Labour
VITE_GOOGLE_MAPS_API_KEY=
```

Never commit `web-app/.env` or place payment merchant secrets in frontend code.

---

## 5. Development, Build & Test Commands

```bash
# Start local Vite dev server (http://localhost:5173)
npm run dev

# Type-check & ESLint
npm run typecheck
npm run lint

# Run automated unit & component tests (Vitest + Testing Library)
npm test

# Production bundle build
npm run build
```

---

## 6. Localization (`en` / `ur` RTL)

Powered by `i18next` in [src/locales/i18n.ts](./src/locales/i18n.ts). Switching to Urdu (`اردو`) updates `<html lang="ur" dir="rtl">` automatically across headers, forms, cards, and navigation. Structure is prepared for adding Punjabi (`pa`).

---

## 7. Troubleshooting

- **CORS Errors on `http://localhost:5173`:** Ensure `CORS_ORIGINS` in root/backend `.env` includes `http://localhost:5173` (default in `backend/src/config/env.ts`).
- **Gateway `503 PROVIDER_NOT_CONFIGURED` on Milestone Pay:** Expected when Easypaisa/JazzCash merchant keys are blank in backend `.env`. Configure sandbox merchant keys to test live gateway initiation.
