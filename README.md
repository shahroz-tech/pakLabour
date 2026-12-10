# Pak-Labour Platform — Complete Setup, Testing & Deployment Guide

**Pak-Labour** is a full-stack construction labour marketplace for Pakistan connecting Customers and Construction Workers across **Web**, **Android/iOS Mobile**, and an **Admin Dashboard**, powered by a single shared **Backend API**, **PostgreSQL + PostGIS database**, **Redis/BullMQ**, **Socket.IO**, and **local sentiment-based worker ranking** (in-process, no external NLP API).

---

## 1. Repository Layout & Default Ports

| Folder | Role | Tech Stack | Default Local URL / Port |
|---|---|---|---|
| `backend/` | Shared REST API + WebSockets (`/chat`) | Node.js, Express, TypeScript, Prisma, Socket.IO | `http://localhost:4000` (Swagger: `/api/docs`) |
| `web-app/` | Customer & Worker Web Portal | React 19, Vite, TypeScript, Tailwind CSS | `http://localhost:5173` |
| `admin-panel/` | Staff & Admin Dashboard | Next.js App Router, TypeScript, Tailwind CSS | `http://localhost:3000` |
| `mobile-app/` | Android & iOS Mobile Application | Flutter, Riverpod, GoRouter, Dio, Socket.IO | Emulator / Physical Device |
| `nlp-service/` | Legacy FastAPI sentiment service (**no longer used** — worker ranking now runs locally in `backend/`) | Python 3.12, FastAPI, Uvicorn | `http://localhost:8000` *(optional)* |
| PostgreSQL + PostGIS | Single Shared Database | `postgis/postgis:16-3.4-alpine` | `localhost:5432` (`paklabour_db`) |
| Redis | Cache & BullMQ Queues | `redis:7-alpine` | `localhost:6379` |
| `docs/` | Architecture, DB Migration, API & Payment Guides | Markdown specs (`01`–`13`, `WEB_MOBILE_API_CONSISTENCY.md`) | — |

---

## 2. Prerequisites (Install on Your Laptop)

- **Git** (`>= 2.40`)
- **Node.js** (`>= 20` or `22 LTS`) and `npm` (`>= 10`)
- **Docker Desktop** (recommended for PostgreSQL + PostGIS, Redis, and NLP service)
- **Python** (`>= 3.12`) *(only needed if running `nlp-service` outside Docker)*
- **Flutter SDK** (`>= 3.24.0`, Dart `>= 3.5.0`) + **Android Studio** + **Java JDK 17** *(for `mobile-app/` & Google Play Store `.aab` builds)*

---

## 3. Environment Configuration (`.env` Files)

Never commit `.env`, API keys, keystores, or merchant secrets to Git.

### Step 3.1 — Root `.env` (Used by `docker-compose.yml`)
From `pak-labour/`:
```bash
cp .env.example .env
```
Edit `pak-labour/.env` and set strong random values:
- `POSTGRES_PASSWORD`: strong DB password
- `DATABASE_URL`: `postgresql://paklabour:<YOUR_PASSWORD>@localhost:5432/paklabour_db?schema=public`
- `JWT_ACCESS_SECRET`: random 64-character secret
- `JWT_REFRESH_SECRET`: different random 64-character secret
- `CORS_ORIGINS`: `http://localhost:3000,http://localhost:5173`
- `INITIAL_SUPER_ADMIN_EMAIL` & `INITIAL_SUPER_ADMIN_PASSWORD`: initial admin credentials used by `npm run seed:admin`
- `EASYPAISA_*` / `JAZZCASH_*`: leave empty until sandbox merchant onboarding (see [docs/08-easypaisa-jazzcash-payment-guide.md](docs/08-easypaisa-jazzcash-payment-guide.md))

### Step 3.2 — Backend `.env` (When running `backend/` directly on host)
`backend/src/config/env.ts` reads `backend/.env` when started outside Docker:
```bash
cp .env backend/.env
```
*(Ensure `DATABASE_URL` points to `localhost:5432` and `REDIS_URL=redis://localhost:6379`.)*

### Step 3.3 — Admin Panel `.env.local`
Create `admin-panel/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
NEXT_PUBLIC_APP_NAME=Pak-Labour Admin
```

### Step 3.4 — Web App `.env`
```bash
cp web-app/.env.example web-app/.env
```
Verify `web-app/.env`:
```env
VITE_API_URL=http://localhost:4000/api/v1
VITE_SOCKET_URL=http://localhost:4000
VITE_APP_NAME=Pak-Labour
VITE_GOOGLE_MAPS_API_KEY=
```

### Step 3.5 — Flutter Mobile App `.env`
```bash
cp mobile-app/.env.example mobile-app/.env
```
Verify `mobile-app/.env`:
```env
# Android Emulator uses 10.0.2.2 to reach your laptop's localhost:4000
# Physical Android phone on Wi-Fi should use your laptop LAN IP (e.g. http://192.168.1.50:4000/api/v1)
API_BASE_URL=http://10.0.2.2:4000/api/v1
SOCKET_URL=http://10.0.2.2:4000
GOOGLE_MAPS_API_KEY=
FIREBASE_ENABLED=false
```

---

## 4. Running All Projects Locally

### Option A — Recommended Hybrid Workflow (Docker Infra + Hot-Reload Apps)

**1. Start PostgreSQL (PostGIS), Redis, and NLP Service in Docker** *(from `pak-labour/`)*:
```bash
docker compose up -d postgres redis nlp-service
```

**2. Initialize Database Schema, Seed Admin & Start Backend** *(Terminal 1, from `pak-labour/backend/`)*:
```bash
cd backend
npm install
npx prisma generate
npx prisma migrate dev
npm run seed:admin
npm run dev
```
Backend is live at `http://localhost:4000` (API Docs: `http://localhost:4000/api/docs`).

**3. Start Customer & Worker Web App** *(Terminal 2, from `pak-labour/web-app/`)*:
```bash
cd web-app
npm install
npm run dev
```
Web App is live at `http://localhost:5173`.

**4. Start Admin Dashboard** *(Terminal 3, from `pak-labour/admin-panel/`)*:
```bash
cd admin-panel
npm install
npm run dev
```
Admin Panel is live at `http://localhost:3000`.

**5. Start Flutter Mobile App** *(Terminal 4, from `pak-labour/mobile-app/`)*:
```bash
cd mobile-app
flutter pub get
flutter run --dart-define-from-file=.env
```
*(If using a physical phone connected via USB with USB Debugging enabled, run `adb reverse tcp:4000 tcp:4000` and set `API_BASE_URL=http://127.0.0.1:4000/api/v1` + `SOCKET_URL=http://127.0.0.1:4000` in `mobile-app/.env`, OR use your laptop's LAN IP.)*

---

### Option B — Full Web Stack via Docker Compose Only

From `pak-labour/`:
```bash
docker compose up --build -d
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run seed:admin
```
Then run `web-app/` (`npm run dev` on `:5173`) and `mobile-app/` (`flutter run --dart-define-from-file=.env`).

### Option C — Running Python NLP Service Manually (Without Docker)
```bash
cd nlp-service
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux:        source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

---

## 5. Complete Pre-Deployment Testing Checklist

Run every suite before deploying to production or Play Store:

```bash
# 1. Backend tests, typecheck, lint & build
cd backend && npm run typecheck && npm run lint && npm test && npm run build

# 2. Web App tests, typecheck, lint & production bundle
cd ../web-app && npm run typecheck && npm run lint && npm test && npm run build

# 3. Admin Panel tests, typecheck, lint & Next.js production build
cd ../admin-panel && npm run typecheck && npm run lint && npm test && npm run build

# 4. Python NLP service test suite
cd ../nlp-service && pytest

# 5. Flutter Mobile App static analysis, unit/widget tests & integration test
cd ../mobile-app && flutter analyze && flutter test && flutter test integration_test/app_flow_test.dart
```

**Manual End-to-End Integration Verification (Against Live DB + Backend):**
1. Register a **Customer** on `web-app` (`http://localhost:5173`) and a **Worker** on `mobile-app` (or vice versa).
2. Post a Job from Customer → verify it appears on Worker's job search and recommendations.
3. Worker submits a price split into milestones (verify sum mismatch is rejected cleanly).
4. Customer accepts the bid → verify `Order` + ordered `ProjectMilestone` rows appear identically on Web, Flutter, and Admin Panel (`http://localhost:3000`).
5. Test milestone checkout with Easypaisa/JazzCash sandbox credentials (or verify clean `503 PROVIDER_NOT_CONFIGURED` when keys are intentionally blank).
6. Worker starts funded milestone → submits completion notes/photos → Customer approves → verify `WorkerWallet.availableBalancePkr` credits net 95% and Admin Dashboard shows updated commission & ledger.
7. Test revision request, dispute freeze, real-time Socket.IO chat across Web ↔ Flutter, Urdu (`اردو` RTL) layout, and review + NLP sentiment result.

---

## 6. Deploying to the Web (Production)

Recommended production topology:
- **`api.yourdomain.com`** → Backend API + Socket.IO + PostgreSQL (PostGIS) + Redis + NLP Service
- **`yourdomain.com`** → Customer & Worker Web Application (`web-app`)
- **`admin.yourdomain.com`** → Admin Dashboard (`admin-panel`)

### Step 6.1 — Production Backend, Database, Redis & NLP (`api.yourdomain.com`)
1. Provision an Ubuntu 24.04 VPS (DigitalOcean, AWS EC2, Hetzner, or Linode) or managed container platform (Railway / Render / ECS) with managed **PostgreSQL + PostGIS** and **Redis**.
2. Set production environment variables on the server:
   - `NODE_ENV=production`
   - `COOKIE_SECURE=true` *(requires HTTPS)*
   - `CORS_ORIGINS=https://yourdomain.com,https://www.yourdomain.com,https://admin.yourdomain.com`
   - Strong 64+ char `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`
   - Production `EASYPAISA_*` & `JAZZCASH_*` credentials with `*_SANDBOX=false`
   - Configure gateway IPN/Webhook callback URLs in merchant portals:
     - `https://api.yourdomain.com/api/v1/payments/webhooks/easypaisa`
     - `https://api.yourdomain.com/api/v1/payments/webhooks/jazzcash`
3. Build and start the backend stack (`docker compose up -d --build postgres redis nlp-service backend`), then run:
   ```bash
   docker compose exec backend npx prisma migrate deploy
   docker compose exec backend npm run seed:admin
   ```
4. Configure **Nginx + Certbot (Let's Encrypt TLS)** in front of port `4000` with WebSocket upgrade headers for `/socket.io/`:
   ```nginx
   server {
       server_name api.yourdomain.com;

       location / {
           proxy_pass http://127.0.0.1:4000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection "upgrade";
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }
   ```
   Run `sudo certbot --nginx -d api.yourdomain.com` to enable HTTPS automatically.

### Step 6.2 — Deploying the Web Application (`web-app` → Vercel / Netlify / Cloudflare Pages)
1. Push your repository to GitHub (private repo recommended).
2. In **Vercel** / **Netlify** / **Cloudflare Pages**, create a new project pointing to root directory `pak-labour/web-app`:
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
   - **Environment variables:**
     - `VITE_API_URL=https://api.yourdomain.com/api/v1`
     - `VITE_SOCKET_URL=https://api.yourdomain.com`
     - `VITE_APP_NAME=Pak-Labour`
   - **SPA Rewrite Rule:** Route all unmatched paths `/*` → `/index.html` (`200`) so React Router routes (`/jobs/...`, `/orders/...`) work on refresh.

### Step 6.3 — Deploying the Admin Dashboard (`admin-panel` → Vercel or Docker VPS)
1. Deploy `pak-labour/admin-panel` to **Vercel** (set Root Directory to `pak-labour/admin-panel`) or run via Docker (`admin-panel` service in `docker-compose.yml` behind Nginx on `admin.yourdomain.com`).
2. Set environment variables:
   - `NEXT_PUBLIC_API_URL=https://api.yourdomain.com/api/v1`
   - `NEXT_PUBLIC_SOCKET_URL=https://api.yourdomain.com`
   - `NEXT_PUBLIC_APP_NAME=Pak-Labour Admin`
3. Sign in at `https://admin.yourdomain.com/login` using the seeded Super Admin account, change the password immediately, and enable TOTP 2FA on `/profile`.

---

## 7. Deploying Mobile App to Google Play Store (`mobile-app/`)

### Step 7.1 — Production Configuration (`mobile-app/.env.production`)
Create `mobile-app/.env.production` (do NOT commit):
```env
API_BASE_URL=https://api.yourdomain.com/api/v1
SOCKET_URL=https://api.yourdomain.com
GOOGLE_MAPS_API_KEY=<RESTRICTED_ANDROID_MAPS_KEY>
FIREBASE_ENABLED=true
```
- Place your production `google-services.json` from Firebase Console inside `mobile-app/android/app/`.
- In Google Cloud Console, restrict your Android Maps API key by package name (`com.paklabour.app`) and your release keystore SHA-1 fingerprint.

### Step 7.2 — Generate Android Release Upload Keystore
Generate a private upload keystore **once** and back it up securely offline (losing it prevents app updates on Play Store):
```bash
keytool -genkey -v -keystore ~/paklabour-upload-key.jks -keyalg RSA -keysize 2048 -validity 10000 -alias paklabour
```
Create `mobile-app/android/key.properties` (excluded from Git):
```properties
storePassword=<YOUR_STORE_PASSWORD>
keyPassword=<YOUR_KEY_PASSWORD>
keyAlias=paklabour
storeFile=/absolute/path/to/paklabour-upload-key.jks
```
Verify `mobile-app/android/app/build.gradle` (or `build.gradle.kts`) reads `key.properties` for the `release` `signingConfigs`, sets your final `applicationId` (e.g., `pk.paklabour.app`), and bumps `version` (e.g. `1.0.0+1`) in `mobile-app/pubspec.yaml`.

### Step 7.3 — Build & Verify the Release App Bundle (`.aab`)
```bash
cd mobile-app
flutter clean
flutter pub get
flutter analyze
flutter test
flutter build appbundle --release --dart-define-from-file=.env.production
```
Output bundle path: `mobile-app/build/app/outputs/bundle/release/app-release.aab`.
*(You can also test a release APK locally on a device first with `flutter build apk --release --dart-define-from-file=.env.production`.)*

### Step 7.4 — Google Play Console Submission
1. Open [Google Play Console](https://play.google.com/console) → **Create App** (`Pak-Labour`, App, Free).
2. Complete **App Content** declarations honestly:
   - **Privacy Policy URL:** `https://yourdomain.com/privacy`
   - **Data Safety:** Declare collection/encryption in transit for Name, Email, Pakistani Phone (`+92`), Optional Location (for nearby workers/jobs), User Photos (job sites, portfolios, verification documents), and Chat messages.
   - **Target Audience & Content Rating (IARC)** + Financial features declaration (Easypaisa/JazzCash redirects).
3. Upload store assets: App icon (`512x512`), Feature graphic (`1024x500`), Phone screenshots showcasing Customer & Worker workflows in English/Urdu.
4. Upload `app-release.aab` to **Internal Testing** / **Closed Testing** track first (required for newer personal developer accounts: run closed testing with testers), verify deep links, permissions, location fallback, chat, and sandbox payments on real Android devices.
5. Once testing passes cleanly, promote the release to **Production**.

*(Optional iOS App Store: On macOS with Xcode & Apple Developer membership, run `flutter build ipa --release --dart-define-from-file=.env.production` and upload via Xcode Organizer or Transporter to App Store Connect.)*

---

## 8. Direct Payments, Notifications & Live Location

These modules extend the existing app without changing its architecture, auth, or
UI style.

- **Messaging (PART A):** "Contact Worker" opens/creates a **direct** conversation
  and navigates straight into it (`POST /conversations/direct`), with real-time
  updates, image attachments (R2), timestamps, unread counts and participant
  authorization.
- **Direct P2P payments (PART B):** no gateway, no escrow, no wallet. Workers add
  receiving accounts; customers pay each other directly and tap **"I've Paid"**;
  the worker taps **"Confirm Received"**. Payment status is separate from work
  status. See [docs/12-direct-payments.md](docs/12-direct-payments.md).
- **Event-based notifications (PART C):** all notifications are created
  **server-side** (job-nearby, new bid, bid accepted/rejected, work
  submitted/approved, revision, message, payment reported/confirmed), stored in
  PostgreSQL, and best-effort pushed via FCM. In-app list + unread badge +
  deep links. See [docs/11-notifications-and-push.md](docs/11-notifications-and-push.md).
- **Live location & distance matching (PART D):** OSM map picker (GPS / search /
  pin) for customers and workers; worker radius **5/10/20/30/50/100 km** (default
  20); matching uses a bounding-box + haversine filter, **not** city names. See
  [docs/13-location-and-distance-matching.md](docs/13-location-and-distance-matching.md).

**Testing results (this round):**

| Check | Result |
|-------|--------|
| Backend `npx tsc --noEmit` | Pass (0 errors) |
| Backend `npx vitest run` | Pass — 7 files, 41 tests |
| Flutter `flutter analyze` | Pass — no errors (pre-existing style lints only) |
| Flutter `flutter test` | Pass — 17 tests (unit + widget) |
| Live R2 / FCM / GPS round-trips | Not run in CI — need real credentials/device |

---

## 9. Local Sentiment-Based Worker Ranking (No External NLP API)

Worker ranking no longer depends on the external FastAPI NLP service or any paid
NLP API. Sentiment is computed **locally in-process** with the open-source
[`sentiment`](https://www.npmjs.com/package/sentiment) npm package.

- **Sentiment service:** `backend/src/modules/nlp/sentiment.service.ts` — returns
  raw score, comparative score, positive/negative word counts, label
  (POSITIVE / NEUTRAL / NEGATIVE), confidence and language-support status. Empty,
  very short, numbers/symbols-only, repeated-word and invalid inputs are handled
  gracefully.
- **Language safety:** the lexicon is English-only. Urdu-script and Roman-Urdu
  reviews are **detected and flagged** (`languageSupported = false`) and excluded
  from sentiment scoring rather than mis-scored. Private chat messages are never analysed.
- **Ranking service:** `backend/src/modules/ranking/ranking.service.ts` — transparent
  weighted 0–100 score persisted on `WorkerProfile.recommendationScore`:

  | Ranking factor | Weight |
  |---|---:|
  | Customer rating | 30% |
  | Successful completion rate | 25% |
  | Relevant skills & category match | 20% |
  | Review sentiment | 15% |
  | Completed-job experience | 10% |

  Review-derived factors use a neutral baseline plus a review-count confidence ramp,
  so new workers are **not penalised** for having no reviews and a single short
  review cannot produce an extreme score.
- **When it updates:** on review submission, on order completion, and on worker
  profile update. Sentiment is analysed once at review time and **persisted**; the
  discovery API only reads the cached score (no analysis on profile reads).
- **Discovery API unchanged:** `GET /api/v1/workers` keeps its existing pagination,
  filters (location / rating / skills / category / availability) and sorting;
  ranking is applied through the existing `recommendationScore` ordering key.
- **Config removed:** `NLP_SERVICE_URL` / `NLP_SERVICE_API_KEY` are no longer used.
  The `nlp-service/` FastAPI project is retained but optional.

Database changes are **additive only** (`SentimentAnalysis.comparativeScore`,
`positiveWords`, `negativeWords`, `languageSupported`, `languageNote`;
`WorkerProfile.rankingUpdatedAt`). Apply them with:

```bash
cd backend
npx prisma generate
npx prisma db push        # or: npx prisma migrate deploy
```

**Testing results (local sentiment ranking round):**

| Check | Result |
|-------|--------|
| Backend `npx tsc --noEmit` | Pass (0 errors) |
| Backend `npx vitest run` | Pass — 8 files, 66 tests (25 new) |
| Cases covered | positive / negative / neutral / empty / short / symbols-only / Urdu-script / Roman-Urdu / repeated-word reviews; no/one/many reviews; duplicate-review, authorization & completion guards; ranking change after a review; unchanged discovery filters + pagination + sorting |

---

## 10. Further Reference Documentation

- **Web ↔ Mobile API Contract & Status Enums:** [docs/WEB_MOBILE_API_CONSISTENCY.md](docs/WEB_MOBILE_API_CONSISTENCY.md)
- **Cloudflare R2 Storage (uploads):** [docs/10-cloudflare-r2-storage.md](docs/10-cloudflare-r2-storage.md)
- **Notifications & Push (FCM):** [docs/11-notifications-and-push.md](docs/11-notifications-and-push.md)
- **Direct P2P Payments & Non-Escrow Milestones:** [docs/12-direct-payments.md](docs/12-direct-payments.md)
- **Live Location & Distance Matching:** [docs/13-location-and-distance-matching.md](docs/13-location-and-distance-matching.md)
- **Easypaisa & JazzCash Merchant Onboarding & Ledger Safety:** [docs/08-easypaisa-jazzcash-payment-guide.md](docs/08-easypaisa-jazzcash-payment-guide.md)
- **Database Architecture (PostgreSQL vs MongoDB Migration Plan):** [docs/09-database-architecture-discrepancy-and-migration-plan.md](docs/09-database-architecture-discrepancy-and-migration-plan.md)
- **Web App Details:** [web-app/README.md](web-app/README.md)
- **Mobile App Details:** [mobile-app/README.md](mobile-app/README.md)
