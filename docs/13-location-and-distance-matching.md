# 13 — Live Location Picker & Distance-Based Matching

Job and worker locations are real coordinates (GPS / map search / manual pin) —
**not** city-name string matching. Matching uses a bounding-box pre-filter plus an
exact haversine distance so only workers inside their own chosen radius are
alerted.

---

## 1. Map provider

**OpenStreetMap tiles via `flutter_map`** — no API key, no billing, no vendor
account. Chosen deliberately for cost/low-friction over Google Maps for the
picker UI.

| Dependency | Version | Role |
|------------|---------|------|
| `flutter_map` | `^8.0.0` | OSM raster tiles + markers |
| `latlong2` | `^0.9.1` | `LatLng` type |
| `geolocator` | `^13.0.2` | GPS + permission handling |
| `geocoding` | `^3.0.0` | Forward/reverse geocoding (platform geocoder) |

Tile URL: `https://tile.openstreetmap.org/{z}/{x}/{y}.png`
(`userAgentPackageName: com.paklabour.app`).

> **OSM tile usage policy:** the public tile server is fine for low-volume/testing.
> For production volume, switch `urlTemplate` to a paid/self-hosted tile provider
> (e.g. MapTiler, Stadia, or your own). `google_maps_flutter` remains in
> `pubspec.yaml` but is **not** used by the picker.

---

## 2. Backend

### Files

| File | Purpose |
|------|---------|
| `backend/src/utils/geo.ts` | `haversineKm()`, `boundingBox()` |
| `backend/src/modules/notifications/notification.service.ts` | `notifyWorkersOfNewJob()` eligibility + radius filter |
| `backend/src/modules/mobile/mobile-marketplace.routes.ts` | `GET/PATCH /workers/me/profile`; job create/publish triggers alerts |

### Schema (`backend/prisma/schema.prisma`)

`WorkerProfile`:

| Field | Type | Notes |
|-------|------|-------|
| `serviceRadiusKm` | `Int @default(20)` | Job-alert radius (km) |
| `jobAlertsEnabled` | `Boolean @default(true)` | Opt in/out of nearby alerts |
| `alertCategoryIds` | `String[] @default([])` | Preferred categories (empty = all) |
| `latitude` / `longitude` | `Float?` | Preferred work location |
| `locationPoint` | `geography(Point,4326)?` | PostGIS column (available for future spatial queries) |

`Job` also has `latitude` / `longitude` (nullable floats) set from the picker when
a customer posts a job.

### Distance matching (`notifyWorkersOfNewJob`)

1. Job must have coordinates, else it returns `0` (no alerts).
2. **Bounding box:** `boundingBox(lat, lng, 100)` narrows the DB scan to a
   rectangle covering the largest selectable radius (100 km).
3. **DB filter:** `jobAlertsEnabled = true`, `latitude`/`longitude` within the box,
   `user.status = ACTIVE`, `user.deletedAt = null`.
4. **Exact filter:** category match (only when the worker set categories) **and**
   `haversineKm(job, worker) <= worker.serviceRadiusKm`.
5. Notifies the first 200 eligible workers with a `NEW_JOB_NEARBY` notification.

`haversineKm` is a great-circle distance (Earth radius 6371 km); `boundingBox`
derives lat/lng deltas from `radiusKm`.

> PostGIS is enabled in the project (`0000_enable_postgis`, `geography(Point,4326)`),
> but pure lat/lng + haversine is used here because it is sufficient, portable, and
> avoids requiring the spatial index for the current volume. The `locationPoint`
> column is kept for a future `ST_DWithin` optimisation.

### API endpoints

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| `GET` | `/workers/me/profile` | Worker | Returns alert settings + skills |
| `PATCH` | `/workers/me/profile` | Worker | Update `serviceRadiusKm`, `jobAlertsEnabled`, `alertCategoryIds`, `latitude`, `longitude` |

Create/publish job (`POST /jobs`, `PATCH /jobs/:id`) accepts `address`, `latitude`,
`longitude` and triggers `notifyWorkersOfNewJob(...)` on publish.

---

## 3. Flutter

| File | Purpose |
|------|---------|
| `mobile-app/lib/core/widgets/location_picker.dart` | `LocationResult`, `LocationPickerField`, `LocationPickerMapScreen` |
| `mobile-app/lib/features/projects/presentation/screens/post_job_screen.dart` | Customer job-site location (GPS / search / pin) |
| `mobile-app/lib/features/worker/presentation/screens/job_alerts_screen.dart` | Worker work location + radius + categories + alerts toggle |
| `mobile-app/lib/features/projects/data/marketplace_repository.dart` | `createJob(address/lat/lng)`, `fetchMyWorkerProfile`, `updateWorkerProfile(...)` |
| `mobile-app/lib/shared/models/marketplace_models.dart` | `MyWorkerProfile` model |

### `LocationResult`

Carries `latitude, longitude, address, locality, city, province, country` and a
`displayText` getter (`address, locality, city`).

### `LocationPickerMapScreen` capabilities

- **GPS:** "Use My Current Location" → `Geolocator.checkPermission /
  requestPermission / getCurrentPosition`, then reverse geocode.
- **Search:** `locationFromAddress(query)` (forward geocoding).
- **Manual pin:** tap the map to move the pin (`MapOptions.onTap`).
- **Reverse geocode:** `placemarkFromCoordinates()` fills address/locality/city/
  province/country when the pin moves or GPS is used.
- **Confirm:** "Confirm This Location" returns the `LocationResult` to the caller.
- **Graceful fallback:** if permission is denied or geocoding fails, the user is
  told to tap the map manually — manual selection always works.

### Worker job-alert settings (`job_alerts_screen.dart`)

- Radius options: **5 / 10 / 20 / 30 / 50 / 100 km** (default 20).
- Enable/disable nearby job alerts (`SwitchListTile`).
- Optional preferred job categories (filter chips).
- Work-location picker (GPS/search/pin) via `LocationPickerField`.
- Privacy note shown in the UI: *"Your exact address is never shown to customers."*
- Saved via `updateWorkerProfile(...)`.

---

## 4. Platform configuration

### Android

Already declared in
`mobile-app/android/app/src/main/AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
```

### iOS

Add usage descriptions to `mobile-app/ios/Runner/Info.plist`:

```xml
<key>NSLocationWhenInUseUsageDescription</key>
<string>Pak-Labour uses your location to show nearby jobs and workers.</string>
```

No Google Maps API key is required for the OSM picker. If you later switch to
`google_maps_flutter`, add the key to `mobile-app/.env`
(`GOOGLE_MAPS_API_KEY=`) and the Android `AndroidManifest.xml` meta-data.

---

## 5. Privacy

- Location is requested **on demand** (when the user opens the picker), never in
  the background.
- **No continuous background tracking.** Alerts use the worker's last saved
  preferred location only.
- Manual pin selection always works when GPS permission is denied.
- The UI shows approximate distances/areas; exact residential addresses are not
  exposed to unrelated users.

---

## 6. Testing results

| Check | Result |
|-------|--------|
| Backend type-check (`npx tsc --noEmit`) | Pass (0 errors) |
| Backend suite (`npx vitest run`) | Pass — 7 files, 41 tests |
| Flutter analyze | Pass — no errors |
| Distance logic | Reviewed: bounding box pre-filter + exact haversine + per-worker radius |
| Radius settings UI | Implemented (5/10/20/30/50/100 km, default 20) |
| Live GPS/map interaction | **Not executed in CI** — requires a device/emulator with a map surface |

### Remaining limitations

1. **Live map/GPS round-trip not verified in CI** — run the app on a device and
   confirm GPS, search, pin-drop and reverse geocoding.
2. **OSM public tile server** is acceptable for testing only; move to a
   production tile host at scale.
3. `PATCH /workers/me/profile` validates `serviceRadiusKm` between 1 and 200; the
   UI exposes a curated subset (5–100).
4. Newly published jobs without coordinates produce **no** nearby alerts by
   design.

---

## 7. Quick verification checklist

```bash
cd backend && npx tsc --noEmit && npx vitest run
cd ../mobile-app && flutter analyze --no-pub && flutter test
```

With a device: set a worker's work location + 20 km radius; post a job ~5 km away
→ worker receives `NEW_JOB_NEARBY`; move the job >20 km away → no alert; set the
worker's alerts off → no alert.
