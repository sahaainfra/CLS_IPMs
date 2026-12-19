# 017 · Scan and Photo

## Server

- Migration `20261219020000_core_capture_records` creates `core_capture_records` with project, company, purpose, record ID, display name, audit columns and a project index. The down script removes the table.
- Migration `20261219020100_core_capture_purpose` adds the purpose foreign key index identified by schema lint. Its down script removes the index.
- `src/shared/captures.js` maps the six page routes to seven entity types and purposes. Progress and incident share a page. The server checks the module permission and flag, file rights and project assignment.
- `core/files/captures.js` registers records with an audit entry and loads permitted destinations. `core/files/access.js` resolves them for reads, QR lookups and writes. `registry.js` lists the table.
- GET `/api/v1/ui/navigation` in `ui/navigation.js` returns capture records available to the signed-in user in the selected projects.
- POST `/api/v1/core/files/uploads`, PUT `/api/v1/core/files/uploads/:id` and POST `/api/v1/core/files/uploads/:id/complete` reuse the resumable file service. Photos carry the capture time, project, device, purpose and available GPS in microdegrees.
- POST `/api/v1/core/record-files` in `core/files/service.js` verifies image type and matching purpose for capture records. It also links a previously uploaded photo in one call.
- GET `/api/v1/core/photos?linked=false` returns the caller's accessible unlinked photos. Omitting the filter preserves the existing linked gallery.
- GET `/api/v1/ui/qr/resolve?code=GRN-101` resolves a bare capture ID or a typed code such as inventory_grn:GRN-101. It checks record access and returns type, ID, name and link.
- `seeds/demo/captures.js`, `users.js` and `index.js` add seven record destinations per demo project plus Raju K (stores) and Meena V (finance). No flags or role grants changed. The demo guard and repeat-seed checks apply.

The server suite passed. `tests/scan-photo.test.js` checks all seven purposes, ownership and project boundaries, listing and linking, retained metadata, and a 403 for a restricted QR lookup. Foundation tests cover the new migration count, audited demo users and extended QR response.

## Screens

- `ScanPhotoSheet.jsx` keeps the three actions, filters rows by server access and supports manual code entry. The lazy ZXing dependency in package.json and package-lock.json provides QR and barcode reading when a native detector is unavailable.
- `CaptureRecord.jsx` previews the stamped compressed photo. Choose a permitted project record and save it, or choose **Save to link later** in the sheet to upload without a destination. Open the unlinked photo from Home to link it. Closing an unsaved preview discards that preview.
- `RecordFiles.jsx` shares the gallery with the record and link views. `upload.js` queues the image in IndexedDB and skips record linking for unassigned uploads.
- `AppShell.jsx` opens the selected destination or resolved record. `labels.js` supplies Telugu controls. The compact Chat bar stays the default, with the optional centre Scan shortcut still available.
- `scan-photo-sheet.spec.js` and `frame-review.js` exercise both entry points, Escape, typed codes, generated QR images, simulated camera and gallery files, save, reload, deferred link, touch targets and XL text. The synthetic delivery photo comes from the existing demo fixture.

## Scope and visual review

The business modules do not yet have full GRN, supplier invoice, worker ID, gate, inspection, progress and incident workflows. These pages attach to scoped server records with those purposes. They do not post goods or create financial transactions. A future business service can register its records or provide a dedicated resolver. F4 shows six rows together. The signed-in sheet shows only the destinations allowed for this person. The isolated example shell keeps its local demonstration data.

I compared all 31 shell images with 016. The scan sheet guidance changed at all four widths. Desktop Chat differed by a narrow edge only. The visual spec writes PNGs directly and has no Playwright snapshot assertions to update. The final signed-in captures below cover the sheet, code, preview, record, saved proof and later linking.

The independent route check passed 60 tests.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The combined 017 and 018 test run passed 91 unit and integration tests and 135 browser tests. The focused run passed 18 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Offline return verification

When a user returns from a receipt to Home or My Work without a connection, the app displays an offline notice and keeps the current project’s photo queue available. Work and notifications refresh automatically after reconnecting. This applies to an open signed-in session. Starting the app from scratch still requires a connection.

The follow-up browser test saves a delivery photo offline, opens its outbox from Home and checks the saved metadata on the server after reconnecting. The photo must belong to GRN-101 in LVR-A and have purpose GRN. All 39 affected browser checks passed across 360, 390, 768 and 1280 px. Database checks, permission audit, lint, type checking, production build and the full-stack smoke test passed.

## Screenshots

- [capture-code-1280](fresh-ui/step-02-frame/capture-code-1280.png)
- [capture-code-360](fresh-ui/step-02-frame/capture-code-360.png)
- [capture-code-390](fresh-ui/step-02-frame/capture-code-390.png)
- [capture-code-768](fresh-ui/step-02-frame/capture-code-768.png)
- [capture-link-1280](fresh-ui/step-02-frame/capture-link-1280.png)
- [capture-link-360](fresh-ui/step-02-frame/capture-link-360.png)
- [capture-link-390](fresh-ui/step-02-frame/capture-link-390.png)
- [capture-link-768](fresh-ui/step-02-frame/capture-link-768.png)
- [capture-ready-1280](fresh-ui/step-02-frame/capture-ready-1280.png)
- [capture-ready-360](fresh-ui/step-02-frame/capture-ready-360.png)
- [capture-ready-390](fresh-ui/step-02-frame/capture-ready-390.png)
- [capture-ready-768](fresh-ui/step-02-frame/capture-ready-768.png)
- [capture-record-1280](fresh-ui/step-02-frame/capture-record-1280.png)
- [capture-record-360](fresh-ui/step-02-frame/capture-record-360.png)
- [capture-record-390](fresh-ui/step-02-frame/capture-record-390.png)
- [capture-record-768](fresh-ui/step-02-frame/capture-record-768.png)
- [capture-saved-1280](fresh-ui/step-02-frame/capture-saved-1280.png)
- [capture-saved-360](fresh-ui/step-02-frame/capture-saved-360.png)
- [capture-saved-390](fresh-ui/step-02-frame/capture-saved-390.png)
- [capture-saved-768](fresh-ui/step-02-frame/capture-saved-768.png)
- [capture-sheet-1280](fresh-ui/step-02-frame/capture-sheet-1280.png)
- [capture-sheet-360](fresh-ui/step-02-frame/capture-sheet-360.png)
- [capture-sheet-390](fresh-ui/step-02-frame/capture-sheet-390.png)
- [capture-sheet-768](fresh-ui/step-02-frame/capture-sheet-768.png)

Visual approval: covered by the owner’s standing approval for queued tasks
