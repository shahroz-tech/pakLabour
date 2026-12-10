# 11 — Event-Based Notifications & Push (FCM)

Notifications are generated **only on the backend**, in response to real domain
events (job published, bid submitted/accepted, work submitted/approved, revision
requested, message received, payment reported/confirmed). Every event is stored
as a row in PostgreSQL **before** any push is attempted, so the in-app list and
unread badge keep working even when push delivery is unavailable.

---

## 1. Architecture

```
Domain event (e.g. bid accepted)
        │
        ▼
createNotification({ userId, type, title, body, metadata, dedupeKey })
        │  1. dedupe check  → returns existing row if dedupeKey already used
        │  2. INSERT Notification (channel=IN_APP, deliveryStatus=SENT)
        │  3. best-effort push ─► sendPushNotification(fcmToken, ...)
        ▼
Flutter: GET /notifications  +  GET /notifications/unread-count
        (foreground FCM message → invalidate unread badge)
```

- **Single entry point:** `createNotification()` in
  `backend/src/modules/notifications/notification.service.ts`.
- **Never called from Flutter.** The client only reads/marks notifications; it
  cannot fabricate them.
- **Fail-safe:** any error in `createNotification` is logged and swallowed
  (returns `null`) so notification problems can never break the primary business
  operation (accepting a bid, submitting work, etc.).
- **Idempotent:** an optional `dedupeKey` (`String? @unique`) prevents duplicate
  records for the same event.

### Backend files

| File | Purpose |
|------|---------|
| `backend/src/modules/notifications/notification.service.ts` | `createNotification`, `notifyWorkersOfNewJob` |
| `backend/src/modules/notifications/push.service.ts` | Best-effort FCM delivery (no-op when unconfigured) |
| `backend/src/utils/geo.ts` | `haversineKm`, `boundingBox` (used by job alerts) |
| `backend/src/modules/mobile/mobile-comms.routes.ts` | Notification list / unread / read endpoints + message notifications |
| `backend/src/modules/mobile/mobile-orders.routes.ts` | Bid / work / revision notifications |
| `backend/src/modules/mobile/mobile-direct-payments.routes.ts` | Payment reported / confirmed notifications |
| `backend/src/modules/mobile/mobile-marketplace.routes.ts` | New-job notifications on publish |

### Flutter files

| File | Purpose |
|------|---------|
| `mobile-app/lib/features/notifications/presentation/screens/notifications_screen.dart` | In-app notification list (read/unread, mark all, tap → deep link) |
| `mobile-app/lib/features/notifications/presentation/widgets/notification_bell.dart` | `unreadNotificationCountProvider` + `NotificationBellButton` badge |
| `mobile-app/lib/core/services/push_notification_service.dart` | `PushNotificationService.instance.init()` — FCM init, permission, token, foreground message |
| `mobile-app/lib/app/app.dart` | Wires FCM token registration + foreground badge refresh |
| `mobile-app/lib/features/authentication/data/auth_repository.dart` | `registerFcmToken()` → `PATCH /auth/me { fcmToken }` |

---

## 2. Notification events

| Event | `type` | Recipient | Deep link |
|-------|--------|-----------|-----------|
| Job published | `NEW_JOB_NEARBY` | Eligible nearby workers | `/jobs/:id` |
| Bid submitted | `NEW_BID` | Job customer | `/jobs/:jobId` |
| Bid accepted → order created | `BID_ACCEPTED` | Worker | `/orders/:orderId` |
| Bid rejected | `BID_REJECTED` | Worker | `/jobs/:jobId` |
| Milestone/work submitted | `WORK_SUBMITTED` | Customer | `/orders/:orderId` |
| Milestone/work approved | `WORK_APPROVED` | Worker | `/orders/:orderId` |
| Revision requested | `REVISION_REQUESTED` | Worker | `/orders/:orderId` |
| New chat message | `NEW_MESSAGE` | Conversation counterparty | `/chat/:conversationId` |
| Customer reported a payment | `PAYMENT_REPORTED` | Worker | `/orders/:orderId` |
| Worker confirmed receipt | `PAYMENT_CONFIRMED` | Customer | `/orders/:orderId` |

Every message carries `metadata.deepLink`, which the Flutter notification list
uses to navigate to the correct screen when tapped.

> **Gap:** there is currently no order-cancellation endpoint, so no
> `ORDER_CANCELLED` notification is emitted. When a cancel action is added, call
> `createNotification({ type: 'ORDER_CANCELLED', ... })` the same way.

---

## 3. New-job proximity alerts (not city-name matching)

`notifyWorkersOfNewJob()` (called when a job is created/published) sends
`NEW_JOB_NEARBY` to workers who:

1. have **job alerts enabled** (`jobAlertsEnabled = true`),
2. have a **preferred location** (`latitude`/`longitude` not null),
3. are an **active, non-deleted** user,
4. **match the job category** (only if the worker set `alertCategoryIds`; an empty
   list means "all categories"),
5. are within their **own configured radius** (`serviceRadiusKm`, default 20 km).

Implementation:

- A cheap **bounding-box pre-filter** (`boundingBox(lat, lng, 100)`) narrows the
  DB scan to at most the largest selectable radius (100 km).
- An exact **haversine** check (`haversineKm`) then filters precisely against each
  worker's own `serviceRadiusKm`.
- At most the first 200 eligible workers are notified per job.

See [13-location-and-distance-matching.md](13-location-and-distance-matching.md)
for the full location/radius model.

---

## 4. API endpoints (mobile, `requireMobileAuth`, base `/api/v1`)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/notifications` | Latest 50 notifications for the current user (newest first) |
| `GET` | `/notifications/unread-count` | `{ unreadCount }` for the badge |
| `POST` | `/notifications/:id/read` | Mark one as read |
| `POST` | `/notifications/read-all` | Mark all as read |

Notification record shape: `id, userId, type, channel, title, body, deliveryStatus,
isRead, metadata (JSON), dedupeKey, sentAt, createdAt`.

---

## 5. Database

New / changed in `backend/prisma/schema.prisma`:

- `Notification.dedupeKey String? @unique` — prevents duplicate rows per event.
- `User.fcmToken String?` — device push token (kept current via `PATCH /auth/me`).

Apply the schema (run outside the sandbox / on your machine or host):

```bash
cd backend
npx prisma generate
npx prisma db push        # or: npx prisma migrate deploy
```

Raw SQL equivalent:

```sql
ALTER TABLE "Notification" ADD COLUMN "dedupeKey" TEXT;
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");
-- fcmToken is already a column on "User" from the auth module.
```

`Notification.dedupeKey` example values: `new-bid:<bidId>`,
`bid-accepted:<bidId>`, `work-submitted:<milestoneId>:<ts>`,
`payment-reported:<paymentId>`, `message:<messageId>:<userId>`,
`job-nearby:<jobId>:<workerId>`.

---

## 6. Push notifications (Firebase Cloud Messaging)

### 6.1 Backend

`push.service.ts` sends via the **legacy FCM HTTP endpoint** when
`FCM_SERVER_KEY` is set, otherwise it logs `push_skipped_unconfigured` and
returns `false` — the in-app notification is still stored.

```env
# backend/.env
FCM_SERVER_KEY=<legacy-server-key>
```

> For production, prefer the **FCM HTTP v1 API** with a service-account JSON
> (`firebase-admin`); the legacy server key is being sunset by Google. The call
> site in `notification.service.ts` stays the same — only `push.service.ts`
> changes.

### 6.2 Flutter (Android & iOS)

1. Add the Firebase config files (never committed):
   - Android: `mobile-app/android/app/google-services.json`
   - iOS: `mobile-app/ios/Runner/GoogleService-Info.plist`
2. Ensure `Firebase.initializeApp()` can resolve options. If you rely on the
   platform config files (rather than `firebase_options.dart`), keep
   `firebase_core` + `firebase_messaging` setup as-is; `PushNotificationService`
   calls `Firebase.initializeApp()` and silently no-ops if it throws.
3. `PushNotificationService.instance.init(...)` (called from `app.dart`)
   requests permission, reads the device token, listens for token refresh, and
   refreshes the unread badge on foreground messages.
4. The token is registered with the backend the moment the user is authenticated
   (`PATCH /auth/me { fcmToken }`), best-effort.
5. **iOS APNs:** enable *Push Notifications* + *Background Modes → Remote
   notifications* in Xcode, upload an APNs key/certificate in the Firebase
   console, and keep the `NSUserNotificationsUsageDescription`/remote-notification
   entitlements in place.

`mobile-app/.env`:

```env
FIREBASE_ENABLED=false   # set true once google-services.json is in place
```

Everything above is optional: with no Firebase config, the app runs normally and
the in-app notification list + badge still work from the database.

---

## 7. Security model

- Notifications are **only** created server-side from authenticated domain
  events; the client cannot create them.
- `GET /notifications*` and `POST /notifications/:id/read` are scoped to
  `mobileUser.userId` — a user can never read or mutate another user's records.
- New-job alerts are only delivered to workers who explicitly opted in and are
  within their own radius; the platform does not blast all workers.
- No worker is tracked continuously — alerts use the worker's last saved
  preferred location only.

---

## 8. Testing results

| Check | Result |
|-------|--------|
| Backend type-check (`npx tsc --noEmit`) | Pass (0 errors) |
| Backend suite (`npx vitest run`) | Pass — 7 files, 41 tests |
| Flutter analyze (notification/FCM code) | Pass — no errors |
| Flutter `test/widget_test.dart` | Pass — 8/8 (notification badge provider exercised via home screens) |
| Live push delivery | **Not executed** — requires a real FCM key + device token |
| New-job proximity alert | Logic verified by unit-level review (bounding box + haversine + radius filter) |

### Remaining limitations

1. **Live FCM round-trip not verified** — needs `FCM_SERVER_KEY` and a real device
   token; the in-app record is stored regardless.
2. **Order-cancel event not wired** — no cancel endpoint exists yet (see §2 gap).
3. Push uses the **legacy FCM endpoint**; migrate to HTTP v1 before Google
   sunsets the legacy key.
4. Foreground notifications refresh the badge only; a foreground banner/snackbar
   is not shown.

---

## 9. Quick verification checklist

```bash
# Backend
cd backend && npx tsc --noEmit && npx vitest run

# Mobile
cd ../mobile-app && flutter analyze --no-pub && flutter test
```

With two accounts (customer + worker): post a job → the nearby worker receives
`NEW_JOB_NEARBY`; submit a bid → customer gets `NEW_BID`; accept the bid →
worker gets `BID_ACCEPTED`; open the notification → it deep-links to the order;
verify the unread badge decrements after marking as read.
