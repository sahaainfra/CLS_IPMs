# 006 · Files, site photos and record history

Open **My work → Files and photos** after signing in to the CLS Infra demo. Select Lakeview Residency (LVR-A) or NH-44 Bridge Package (NH44-B) within your assigned scope. **Revisions → Files and photos** opens the files on a specific revision. The existing demo projects supply the records. No production photos or personal identity documents were seeded.

## Data model

The repository already had `core_audit`, a local photo picker and chat compression. It lacked the referenced file store and document tables. The implementation reuses the audit rows and camera code. All document routes call the same service.

Migration pair in `migrations/` — `20261218180000_core_file_meta.up.sql` and `20261218180000_core_file_meta.down.sql`. The six tables share id, company_id, created_at, created_by, updated_at, updated_by, deleted_at and version. The purpose catalogue is global.

| Table | Additional columns |
|---|---|
| core_files | name, mime, size_bytes, sha256, project_id, received_at, request_key, fingerprint, scan_status |
| core_file_meta | file_id (primary and foreign key), taken_at, lat, lng, accuracy_m, purpose, project_id, site_id, entity_type, entity_id, activity_code, device_id, stamped, exif_taken_at, exif_lat, exif_lng, time_mismatch, gps_mismatch |
| core_photo_purposes | code, label |
| core_record_files | entity_type, entity_id, file_id, kind, caption, removal_reason, request_key, fingerprint |
| core_file_uploads | request_key, descriptor, byte_offset, file_id |
| core_audit_chain | audit_id, seq, action, previous_hash, entry_hash |

The migration runner chains existing audit rows in company, creation and ID order. The down script removes the new catalogue, links, sessions, chain, migration flag rows and index. Back up the database and original files together before rollback.

The 12 purposes are GRN (material receipt), INVOICE (supplier invoice), ID_PROOF (ID proof), GATE (security and gate entry), INSPECTION (inspection), PROGRESS (site progress), INCIDENT (incident), MILESTONE (milestone), DELAY (delay), METER (machine or electricity meter), DELIVERY (concrete ticket and pour) and OTHER.

## HTTP interface

All paths below start with `/api/v1`. Creates need an Idempotency-Key. The upload and the link each enforce uniqueness per company, user and key. Conflicting reuse returns 409. Binary downloads return file bytes. Lists use data and gallery pagination includes page, size and total.

| Method | Path | Operation |
|---|---|---|
| POST | /core/files | Multipart file and facts |
| POST | /core/files/uploads | Begin or resume by key |
| PUT | /core/files/uploads/:id?offset= | Append up to 1 MiB of binary data |
| POST | /core/files/uploads/:id/complete | Validate, store and return file |
| GET | /core/files | List accessible files |
| GET | /core/files/:id | File, metadata and signed links |
| GET | /core/files/:id/download | Signed original, preview or thumb |
| GET | /core/photo-purposes | Purpose catalogue |
| GET | /core/photos | Linked images by projectId, purpose, from, to and entityType |
| GET, POST | /ui/objects/:type/:id/documents | List or attach |
| DELETE | /ui/objects/:type/:id/documents/:linkId | Soft remove with reason |
| GET, POST | /core/record-files | Same list or attach with entityType and entityId |
| DELETE | /core/record-files/:linkId | Same removal |
| GET | /ui/objects/:type/:id/timeline | Record history |
| GET | /core/audit/record | Same history by entityType and entityId |
| GET | /ui/qr/resolve?code= | Resolve an authorized type:id |

## Rules and integration

- The flag `ff.core.files` is on in development, test and the opt-in demo. Staging and production follow the existing disabled foundation gates. The baseline gives the 30 roles `core.file.view`, `core.file.attach` and `core.audit.view` within assignment scope. The record resolver must also grant access.
- Register `deps.fileResolvers[entityType](actor, entityId)` returning projectId, canView, canAttach and optional canRemove, approved, approvedKinds and approvedRemovalKinds. Unknown records fail closed. A file belongs to one record. Only its uploader can create the link. Approved additions and removals require separate explicit kind lists. In-force revisions accept PROOF_AFTER_APPROVAL from a permitted reviser and prohibit removal. Draft attachments use REVISION.
- The private disk store defaults to `data/files`. Originals keep their bytes. JPEG, PNG, WebP and HEIC images up to 15 MiB and 64 million pixels get JPEG previews up to 1600 px and thumbnails up to 400 px. PDFs up to 25 MiB get signature and end-marker checks. Signed links expire after 15 minutes and require the same authorized user.
- Phone capture time and receipt time are separate UTC values. GPS uses integer microdegrees and accuracy in metres. EXIF fills missing values. Camera times without offsets are interpreted as Indian Standard Time. Differences above two hours or 500 m set review flags. Stamped previews show time and available coordinates. The gallery uses UTC day boundaries.
- `audit(db)` supplies `writeAudit(actor, {entity, entityId, action, before, after})`. Existing positional callers share the same writer. Audit actions include begin, chunk, complete, upload, metadata, attach and remove. Each company has a SHA-256 chain. Record responses mask Aadhaar, bank account and authentication fields. The chain detects changes against retained hashes and has no external anchor.
- IndexedDB stores the original and capture facts under the signed-in company and user. Reopening the app, going online or the one-minute retry resumes sending. The server checks the queue owner. Permanent errors remain visible for retry or discard.

## Screens

Paths are relative to `src/client/`.

| File | Change |
|---|---|
| modules/files/index.js | Register the file page gate and path. |
| modules/files/FilePage.jsx | Switch between record files, project gallery and history. |
| modules/files/labels.js | English and Telugu labels and purpose names. |
| platform/device/camera.js | Read phone time and location and render the local stamp. |
| platform/forms/capture.jsx | Share camera, file selection and validation. |
| platform/device/syncQueue.js | Persist pending items and coordinate retries. |
| platform/files/upload.js | Send chunks, attach files and refresh signed links. |
| platform/workdesk/RecordFiles.jsx | Show proofs, gallery filters, queue, preview and removal reason. |
| platform/workdesk/RecordHistory.jsx | Show actor, action, time and masked changes. |
| platform/workdesk/recordFiles.css | Two columns on phones, touch sizing and larger layouts. |
| platform/workdesk/index.js | Export shared parts. |
| platform/workdesk/ScanPhotoSheet.jsx | Reuse PhotoField in the existing picker. |
| platform/messages/media.js | Keep the chat compression import compatible. |
| platform/shell/AppShell.jsx | Add navigation and automatic sync. |
| modules/revisions/RevisionPage.jsx | Attach proof to a newly created draft or open revision files. |
| platform/workdesk/RevisionHistory.jsx | Open files for the selected revision. |
| platform/workdesk/StartRevisionSheet.jsx | Restrict attachment types and size. |

## Operational limits

The optional scanFile hook requires a positive result when configured. No antivirus service was supplied, so unscanned uploads carry NOT_CONFIGURED. Disk storage needs a persistent private volume. Delivery needs the app open or reopened under the original account. GPS depends on browser permission. A gallery selection uses the phone selection time and position, with EXIF differences retained for review. The standalone local chat and scan demo still save locally. Server uploads use records with registered access rules.

## Verification

| Command | Result |
|---|---|
| npm run migrate | Applied locally. Repeat run had nothing to apply. |
| npm run erp:migration-check | 38 passed, including six file and audit tests and fresh, rollback and reapply checks. |
| npm run erp:db-lint | 33 tables checked. |
| npm run lint | Passed. |
| npm run typecheck | Passed. |
| npm run build | Passed with dependency directive warnings. |
| npm test | 53 unit tests and 90 Playwright tests passed. |
| npm run erp:route-check | 36 passed. |
| npm run erp:permission-audit | 18 file and audit handlers, 6 revision handlers, 10 workflow handlers and 13 IAM handlers checked across 30 roles and 30 permissions. |
| git diff --check | Passed. |

Counts overlap. Foundation checks are part of the unit suite and route checks rerun part of Playwright. The record-files browser tests used real offline mode in Chromium with simulated GPS and synthetic images. They checked sync, gallery filtering, signed previews, removal, history, XL layout and touch target dimensions. A separate built-app check created a revision with a generated HEIC, queued a PDF offline and reopened both links after reload. The two-photo layout was checked at all four widths using an isolated test database. Physical phone camera hardware was not tested.

## Screenshots

The illustrated site scenes are test fixtures. Each link opens a full screenshot.

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 |
|---|---|---|---|---|
| Record files | [360](fresh-ui/006/files-360.png) | [390](fresh-ui/006/files-390.png) | [768](fresh-ui/006/files-768.png) | [1280](fresh-ui/006/files-1280.png) |
| Add proof | [360](fresh-ui/006/capture-360.png) | [390](fresh-ui/006/capture-390.png) | [768](fresh-ui/006/capture-768.png) | [1280](fresh-ui/006/capture-1280.png) |
| Stamped preview | [360](fresh-ui/006/preview-360.png) | [390](fresh-ui/006/preview-390.png) | [768](fresh-ui/006/preview-768.png) | [1280](fresh-ui/006/preview-1280.png) |
| Site photos | [360](fresh-ui/006/gallery-360.png) | [390](fresh-ui/006/gallery-390.png) | [768](fresh-ui/006/gallery-768.png) | [1280](fresh-ui/006/gallery-1280.png) |
| Record history | [360](fresh-ui/006/history-360.png) | [390](fresh-ui/006/history-390.png) | [768](fresh-ui/006/history-768.png) | [1280](fresh-ui/006/history-1280.png) |
| Start revision | [360](fresh-ui/006/revision-start-360.png) | [390](fresh-ui/006/revision-start-390.png) | [768](fresh-ui/006/revision-start-768.png) | [1280](fresh-ui/006/revision-start-1280.png) |
| Revision links | [360](fresh-ui/006/revision-history-360.png) | [390](fresh-ui/006/revision-history-390.png) | [768](fresh-ui/006/revision-history-768.png) | [1280](fresh-ui/006/revision-history-1280.png) |

Visual approval: approved by the owner
