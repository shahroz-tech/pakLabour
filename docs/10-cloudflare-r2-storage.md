# 10 — Cloudflare R2 Storage Integration

Object storage for images and files is handled by **Cloudflare R2** through its
S3-compatible API. PostgreSQL (Supabase) remains the system of record — R2 stores
binaries, Postgres stores metadata. Image binaries are **never** stored in Postgres.

---

## 1. Architecture

```
Flutter  ──1. POST /storage/uploads────────►  Express (auth + validation)
         ◄─2. { fileId, uploadUrl (presigned PUT), headers }─
Flutter  ──3. PUT bytes ───────────────────►  Cloudflare R2 (direct, no JWT sent)
Flutter  ──4. POST /storage/uploads/:id/confirm──►  Express (HeadObject verify)
         ◄─5. { fileId, url, visibility, ... }─
Flutter  ──6. display url ─────────────────►  Public CDN  OR  backend content endpoint
                                                    └─ 302 redirect ─► presigned GET
```

- **R2 credentials live only on the backend.** Mobile clients only ever receive a
  short-lived presigned URL scoped to a single object.
- **Upload URL TTL:** 5 min. **Download URL TTL:** 5 min.
- Object keys are unique (`crypto.randomUUID()`) — original filenames are never used
  as keys.

### Backend files

| File | Purpose |
|------|---------|
| `backend/src/modules/storage/r2.client.ts` | Singleton S3 client, endpoint/bucket resolution, `isR2Configured()` |
| `backend/src/modules/storage/storage.constants.ts` | Category → prefix, visibility, max size, allowed MIME types |
| `backend/src/modules/storage/storage.schemas.ts` | Zod request validation |
| `backend/src/modules/storage/storage.service.ts` | Presign, confirm, read authorization, list, delete, cleanup |
| `backend/src/modules/storage/storage.routes.ts` | `mobileStorageRouter` + `adminStorageRouter` |
| `backend/src/app.ts` | Mounts both routers |

### Flutter files

| File | Purpose |
|------|---------|
| `mobile-app/lib/features/storage/data/upload_service.dart` | `UploadService`, `StoredFile`, `StorageCategory`, `uploadServiceProvider` |
| `mobile-app/lib/core/widgets/image_upload_field.dart` | `pickImageFile`, `compressImage`, `AuthImage`, `ImageUploadField` |

---

## 2. Environment variables (backend only — never in Flutter)

Add to `backend/.env` (and your host's env, e.g. Railway):

```env
STORAGE_PROVIDER=local
R2_ACCOUNT_ID=<your-cloudflare-account-id>
R2_ACCESS_KEY_ID=<r2-access-key-id>
R2_SECRET_ACCESS_KEY=<r2-secret-access-key>
R2_BUCKET_NAME=paklabour-storage
R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
R2_PUBLIC_BASE_URL=https://cdn.yourdomain.com
```

- `R2_ENDPOINT` is optional; if empty it is derived from `R2_ACCOUNT_ID`.
- `R2_PUBLIC_BASE_URL` is optional. When set, **public** files are served straight
  from it (custom domain / `r2.dev`). When empty, public files fall back to the
  backend content endpoint.
- Uploads return `503 STORAGE_NOT_CONFIGURED` until all required `R2_*` vars are set,
  so existing non-storage functionality keeps working before R2 is configured.

---

## 3. Cloudflare R2 setup (one-time)

1. **Create the bucket** — Cloudflare dashboard → R2 → *Create bucket* → name it
   `paklabour-storage`.
2. **Create an API token** — R2 → *Manage R2 API Tokens* → *Create API token* with
   **Object Read & Write** permission scoped to this bucket. Copy the
   *Access Key ID*, *Secret Access Key*, and your *Account ID* into the env vars above.
3. **Public delivery (optional but recommended for public images):**
   - Easiest: R2 → bucket → *Settings* → enable **Public access (r2.dev)** and use that
     URL as `R2_PUBLIC_BASE_URL`.
   - Production: connect a **custom domain** (e.g. `cdn.yourdomain.com`) to the bucket
     and use it as `R2_PUBLIC_BASE_URL`.
   - Public objects use this base; private objects always use presigned URLs.
4. **CORS** — allow your clients to `PUT` directly to the bucket. In R2 → bucket →
   *Settings* → *CORS policy*, add:

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

> Native mobile clients are not subject to browser CORS, but keep the policy in place
> for any web client and for presigned redirects.

---

## 4. Storage layout (single bucket)

```
paklabour-storage/
├── profiles/customers/<userId>/<uuid>.jpg
├── profiles/workers/<userId>/<uuid>.jpg
├── profiles/workers/portfolio/<userId>/<uuid>.jpg
├── jobs/<userId>/<uuid>.jpg
├── work-evidence/<userId>/<uuid>.jpg
├── chat-attachments/<userId>/<uuid>.jpg
└── documents/<userId>/<uuid>.pdf
```

| Category | Prefix | Visibility | Max | MIME |
|----------|--------|-----------|-----|------|
| `customer-profile` | `profiles/customers/` | PUBLIC | 8 MB | images |
| `worker-profile` | `profiles/workers/` | PUBLIC | 8 MB | images |
| `worker-portfolio` | `profiles/workers/portfolio/` | PUBLIC | 10 MB | images |
| `job-image` | `jobs/` | PUBLIC | 10 MB | images |
| `work-evidence` | `work-evidence/` | **PRIVATE** | 10 MB | images |
| `chat-attachment` | `chat-attachments/` | **PRIVATE** | 10 MB | images |
| `document` | `documents/` | **PRIVATE** | 15 MB | images + PDF |

---

## 5. Database

A single `FileAsset` model stores metadata only (File ID, Owner ID, object key,
original filename, MIME type, size, category, entity type/ID, visibility, status,
created timestamp). See `backend/prisma/schema.prisma`.

Apply the schema (run outside the sandbox / on your machine or host):

```bash
cd backend
npx prisma generate
npx prisma db push        # or: npx prisma migrate deploy
```

Raw SQL equivalent (if you prefer a migration):

```sql
CREATE TYPE "FileVisibility" AS ENUM ('PUBLIC', 'PRIVATE');
CREATE TYPE "FileStatus" AS ENUM ('PENDING', 'UPLOADED', 'DELETED');

CREATE TABLE "FileAsset" (
  "id" TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "objectKey" TEXT NOT NULL UNIQUE,
  "bucket" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "category" TEXT NOT NULL,
  "entityType" TEXT,
  "entityId" TEXT,
  "visibility" "FileVisibility" NOT NULL DEFAULT 'PRIVATE',
  "status" "FileStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3)
);
CREATE INDEX "FileAsset_ownerId_createdAt_idx" ON "FileAsset"("ownerId", "createdAt");
CREATE INDEX "FileAsset_entityType_entityId_idx" ON "FileAsset"("entityType", "entityId");
CREATE INDEX "FileAsset_status_idx" ON "FileAsset"("status");
```

---

## 6. API endpoints

### Mobile (auth: `requireMobileAuth`) — base `/api/v1`

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/storage/uploads` | Request an upload intent → `{ fileId, objectKey, uploadUrl, method:PUT, headers, expiresIn, visibility }` |
| `POST` | `/storage/uploads/:fileId/confirm` | Verify object in R2 (HeadObject) → mark `UPLOADED`, return `{ fileId, url, ... }` |
| `GET`  | `/storage/files` | List files (own; filter by `entityType`, `entityId`, `category`) |
| `GET`  | `/storage/files/:fileId` | File metadata + display URL |
| `GET`  | `/storage/files/:fileId/content` | Authorized delivery — 302 redirect to public CDN or presigned GET |
| `DELETE` | `/storage/files/:fileId` | Delete own file (removes R2 object + soft-deletes record) |

### Admin (auth: `requireAuth`) — base `/api/v1/admin`

Same endpoints as above under `/storage/...`, plus:

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/storage/cleanup` | Purge abandoned `PENDING` uploads (default: older than 24h) |

**Request body for `POST /storage/uploads`:**

```json
{
  "category": "job-image",
  "filename": "site.jpg",
  "contentType": "image/jpeg",
  "sizeBytes": 812345,
  "entityType": "project",
  "entityId": "clx..."
}
```

---

## 7. Security model

- MIME type + size validated **server-side** against the category config before a
  presigned URL is issued.
- PRIVATE files (`work-evidence`, `chat-attachment`, `document`) are **never** publicly
  readable. `canReadFile()` allows only the owner, an admin, or a counterparty related
  to the file's entity (chat conversation participants / project customer & worker).
- Content delivery for private files authorizes first, then redirects to a 5-minute
  presigned GET. The R2 bucket/key is never exposed in the client URL.
- Deletion requires ownership (or admin). Deleting removes the R2 object and
  soft-deletes the `FileAsset` row.
- `cleanupOrphanedUploads` removes abandoned PENDING intents + their objects.
- No binary data is ever written to PostgreSQL.

---

## 8. Flutter usage

```dart
// One-off upload
final stored = await ref.read(uploadServiceProvider).uploadImage(
  file: file,
  category: StorageCategory.jobImage,
  entityType: 'project',
  entityId: jobId,
);

// Drop-in UI field (pick from gallery/camera, compress, progress, retry, preview)
ImageUploadField(
  category: StorageCategory.workEvidence,
  label: 'Work Evidence Photos (optional)',
  maxFiles: 6,
  entityType: 'project',
  entityId: orderId,
  onChanged: (files) => photos = files,
)
```

`ImageUploadField` supports: gallery/camera selection, compression
(`flutter_image_compress`, quality 82 / min 1600px), upload progress, loading & error
states, preview thumbnails, and retry on failure. `UploadService` transparently
re-requests a fresh presigned URL once if an upload URL has expired (HTTP 403).
`AuthImage` attaches the mobile JWT **only** when the URL host is the Pak-Labour API
host (private content endpoint); public CDN URLs are fetched without auth.

Wired into: profile avatars (`profile_settings_screen.dart`), job photos
(`post_job_screen.dart`), proposal work photos (`submit_proposal_screen.dart`),
milestone evidence (`order_detail_milestones_screen.dart`), and chat image
attachments (`chat_room_screen.dart`).

---

## 9. Testing results

| Check | Result |
|-------|--------|
| Backend type-check (`npx tsc --noEmit`) | Pass (0 errors) |
| Prisma client generation | Pass — `FileAsset` recognized |
| Flutter analyze (storage code) | Pass — no errors from new/edited storage files |
| Tenant isolation logic | Reviewed: owner/admin/counterparty checks in `canReadFile` |
| Live upload/download against R2 | **Not executed** — requires real R2 credentials |
| `prisma db push` | **Not executed in CI sandbox** — run on your machine/host (network-restricted) |

### Remaining limitations

1. **Live R2 round-trip not verified** — run `POST /storage/uploads` → `PUT` →
   `confirm` → `GET /content` once credentials are set.
2. **Schema not yet applied** to the database — run `prisma generate` + `prisma db push`.
3. **Orphan cleanup is manual** — `POST /api/v1/admin/storage/cleanup` is not yet on a
   scheduler (a cron/BullMQ job can call `cleanupOrphanedUploads()`).
4. Legacy `avatarUrl` / `imageUrls` fields accept any string; they are populated with the
   stored file URL but are not FK-constrained to `FileAsset`.

---

## 10. Quick verification checklist

```bash
# Backend
cd backend
npx prisma generate
npx prisma db push
npx tsc --noEmit

# Mobile
cd ../mobile-app
flutter analyze --no-pub
```

Then, with R2 credentials configured, exercise: profile avatar (public), job photo
(public), chat attachment (private, verify 403 for a non-participant), work evidence
(private, verify owner + counterparty access), delete, and admin cleanup.
