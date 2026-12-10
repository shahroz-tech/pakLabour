# Pak-Labour Flutter Mobile Application (`mobile-app`)

**Pak-Labour** is a Fiverr-style construction labour marketplace mobile application for **Pakistan**, connecting homeowners and businesses (**Customers**) with construction artisans and contractors (**Workers**: Masons, Electricians, Plumbers, Carpenters, Painters, Tile Installers, Welders, Contractors).

The mobile application connects directly to the **shared Pak-Labour backend API** (`../backend`), shared **PostgreSQL + PostGIS database**, **Socket.IO** server, and **local sentiment-based worker ranking** (computed in-process by the backend — no external NLP API), alongside the **Next.js Admin Dashboard** (`../admin-panel`).

---

## 1. Environment & Compatibility

- **Flutter SDK:** `>= 3.24.0` (Dart SDK `>= 3.5.0 < 4.0.0`)
- **Primary Target:** Android (`minSdk` recommended `23+`, `targetSdk` `34+`)
- **iOS Compatibility:** Included (`ios/Runner/Info.plist` with location & media permissions)
- **Design System:** Material 3, high-contrast navy (`#0F2A4A`) + amber (`#D97706`) palette, 48–56dp touch targets, English (`en`) and Urdu RTL (`ur`) localization (`AppLocalizations` + `localeProvider`).

---

## 2. Clean Architecture & Folder Structure

```text
mobile-app/
├── android/app/src/main/AndroidManifest.xml
├── ios/Runner/Info.plist
├── assets/
│   ├── images/
│   └── icons/
├── lib/
│   ├── app/
│   │   ├── app.dart                         # MaterialApp.router, Theme, EN/UR RTL Localization
│   │   ├── localization/app_localizations.dart
│   │   ├── router/app_router.dart           # GoRouter auth guards + customer/worker bottom shells
│   │   └── theme/app_theme.dart
│   ├── core/
│   │   ├── constants/
│   │   │   ├── api_endpoints.dart
│   │   │   └── pakistani_cities.dart
│   │   ├── errors/api_exception.dart
│   │   ├── network/
│   │   │   ├── dio_client.dart              # JWT refresh interceptor + error mapper
│   │   │   └── providers.dart
│   │   ├── storage/
│   │   │   ├── local_cache_service.dart     # Hive cache for categories/offline continuity
│   │   │   └── secure_storage_service.dart  # JWT access/refresh secure storage
│   │   ├── utils/
│   │   │   ├── currency_formatter.dart      # PKR formatting
│   │   │   └── validators.dart              # +92 / 03XXXXXXXXX validation & milestone sum check
│   │   └── widgets/labour_widgets.dart      # Large-target accessible buttons, banners, dialogs
│   ├── features/
│   │   ├── authentication/                  # Splash, Onboarding, Login, Register, Forgot Password
│   │   ├── customer/                        # Customer Home Dashboard
│   │   ├── worker/                          # Worker Home Dashboard
│   │   ├── workers/                         # Find Workers (GPS/City/Category) & Public Profile
│   │   ├── projects/                        # Post a Job, Customer Projects, Find Jobs
│   │   ├── proposals/                       # Send Your Price (Milestones) & Compare Proposals
│   │   ├── orders/                          # Worker Orders list + OrdersRepository
│   │   ├── milestones/                      # Order Detail & Per-Milestone Action State Machine
│   │   ├── payments/                        # Easypaisa & JazzCash Checkout + Verify Payment
│   │   ├── earnings/                        # Worker Wallet, Ledger & Withdrawal Requests
│   │   ├── chat/                            # Conversations List & Socket.IO Chat Room
│   │   ├── notifications/                   # In-app Notifications Center
│   │   ├── reviews/                         # Submit Review & Rating (NLP analyzed server-side)
│   │   └── profile/                         # Profile, Role Switch (Customer <-> Worker), CNIC, UR/EN
│   ├── shared/models/marketplace_models.dart
│   └── main.dart
├── test/
│   ├── unit_test.dart
│   └── widget_test.dart
├── integration_test/
│   └── app_flow_test.dart
├── .env.example
├── analysis_options.yaml
└── pubspec.yaml
```

---

## 3. State Management, Routing & Networking

- **State Management:** `flutter_riverpod` (`AuthController`, `localeProvider`, feature `FutureProvider.autoDispose` providers).
- **Navigation:** `go_router` with role-aware redirect guards (`/customer/*` vs `/worker/*`) and shared routes (`/orders/:id`, `/payments/milestone`, `/chat/:id`, `/notifications`, `/profile`).
- **Networking:** `dio` wrapped in `DioClient` with single-flight automatic JWT refresh (`POST /api/v1/auth/refresh`), `ApiException` mapping, and `flutter_secure_storage` token persistence.
- **Offline Cache:** `hive_flutter` stores categories and reference lists locally (`LocalCacheService`) for resilience on weak 3G/4G connections.

---

## 4. Environment Variables (`.env`) Setup

1. Copy `.env.example` to `.env` inside `mobile-app/`:
   ```bash
   cp .env.example .env
   ```
2. Update values as needed for your local setup:
   ```env
   # Android Emulator uses 10.0.2.2 to reach host localhost:4000
   # Physical phone on LAN should use your laptop LAN IP (e.g. http://192.168.1.50:4000/api/v1)
   API_BASE_URL=http://10.0.2.2:4000/api/v1
   SOCKET_URL=http://10.0.2.2:4000
   GOOGLE_MAPS_API_KEY=your_android_ios_maps_api_key_here
   FIREBASE_ENABLED=false
   ```
3. Never commit `mobile-app/.env`, `google-services.json`, or `GoogleService-Info.plist`.

---

## 5. Android & iOS Setup

### Android
- Manifest permissions already declared in `android/app/src/main/AndroidManifest.xml`:
  `INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `CAMERA`, `READ_MEDIA_IMAGES`, `POST_NOTIFICATIONS`.
- Pass Google Maps key cleanly via Gradle manifest placeholder or `res/values/strings.xml` referencing `com.google.android.geo.API_KEY`.
- Ensure Android emulator uses `10.0.2.2:4000` (or run `adb reverse tcp:4000 tcp:4000` to use `localhost:4000`).

### iOS
- Location, camera, and photo library usage descriptions are configured in `ios/Runner/Info.plist`.
- Run `cd ios && pod install` on macOS before running on an iOS Simulator/device.

---

## 6. Firebase Cloud Messaging (Push Notifications)

- When `FIREBASE_ENABLED=true`, place `google-services.json` in `mobile-app/android/app/` and `GoogleService-Info.plist` in `mobile-app/ios/Runner/`.
- When `FIREBASE_ENABLED=false` (default local setup without Firebase files), `main.dart` skips `Firebase.initializeApp()` gracefully and in-app notifications work via `GET /api/v1/notifications`.

---

## 7. Real-Time Chat (Socket.IO)

- Connects to `${SOCKET_URL}/chat` using the user's JWT `auth.token` handshake.
- Joins conversation rooms (`conversation:join`) and emits/receives live messages (`message:send`, `message:new`), backed persistently by `POST /api/v1/conversations/:id/messages`.

---

## 8. Location, Maps & GPS Discovery

- Uses `geolocator` with explicit rationale and graceful fallback to manual Pakistani city/area dropdown (`Lahore`, `Karachi`, `Islamabad`, `Rawalpindi`, `Faisalabad`, `Multan`, `Peshawar`, `Quetta`, `Sialkot`, `Gujranwala`, `Hyderabad`, `Bahawalpur`).
- Worker street addresses are never exposed in public discovery responses; only city, area, and approximate distance (km) are displayed.

---

## 9. Urdu (RTL) & English Localization

- Instant language switcher inside **Profile & Settings** (`localeProvider`) switching between English (`en`) and everyday Urdu (`ur` with automatic Right-to-Left layout via `MaterialApp`).
- Architecture supports adding additional regional languages (e.g., Punjabi `pa`) cleanly inside `lib/app/localization/app_localizations.dart`.

---

## 10. Models & Serialization (`freezed` / `json_serializable`)

- `pubspec.yaml` includes `freezed_annotation`, `json_annotation`, `build_runner`, `freezed`, and `json_serializable`.
- Core marketplace models (`lib/shared/models/marketplace_models.dart`) provide explicit constructors, `fromJson`/`toJson`, and `copyWith` so the app compiles and tests immediately without requiring pre-generated `.freezed.dart`/`.g.dart` build artifacts.
- If you add `@freezed` models later, run:
  ```bash
  dart run build_runner build --delete-conflicting-outputs
  ```

---

## 11. Running the App on Your Laptop

### Step 1: Start Backend, PostgreSQL+PostGIS, Redis & NLP Service
From `pak-labour/`:
```bash
docker compose up -d postgres redis nlp-service
cd backend
npm install
npx prisma migrate dev
npm run seed:admin
npm run dev
```

### Step 2: Run the Flutter Mobile App
From `pak-labour/mobile-app/`:
```bash
flutter pub get
flutter run --dart-define-from-file=.env
```

---

## 12. Building Release Artifacts

```bash
# Android App Bundle (Google Play)
flutter build appbundle --release --dart-define-from-file=.env

# Android Split APKs (Direct testing / sideloading)
flutter build apk --split-per-abi --release --dart-define-from-file=.env
```

---

## 13. Running Automated Tests

```bash
cd mobile-app
flutter pub get
flutter analyze
flutter test
flutter test integration_test/app_flow_test.dart
```

**Note on verification status:** Flutter/Dart SDKs were not installed in the initial authoring environment, so please execute `flutter pub get && flutter analyze && flutter test` on your laptop after setting up Flutter SDK and `.env`.

---

## 14. Easypaisa & JazzCash Payment Setup

See the dedicated merchant & ledger guide: [docs/08-easypaisa-jazzcash-payment-guide.md](../docs/08-easypaisa-jazzcash-payment-guide.md).

---

## 15. Troubleshooting

- **Android Emulator cannot reach `localhost:4000`:** Use `http://10.0.2.2:4000/api/v1` in `mobile-app/.env`, or run `adb reverse tcp:4000 tcp:4000`.
- **Gateway returns `503 PROVIDER_NOT_CONFIGURED`:** Expected when Easypaisa/JazzCash merchant keys in root `.env` are blank. Fill in sandbox credentials and restart the backend server.
- **Physical Android phone timeout:** Ensure your laptop and phone are on the same Wi-Fi, set `API_BASE_URL=http://<YOUR_PC_LAN_IP>:4000/api/v1`, and allow inbound TCP port `4000` in Windows Firewall.
