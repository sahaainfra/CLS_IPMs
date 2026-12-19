# 019 · Chat photos and scan cards

## Server

- `20261219030000_msg_media.up.sql` adds `msg_media` with a sender-scoped retry key, project index and one reference to an existing file or scanned code per message.
- `20261219030000_msg_media.down.sql` removes the new table and indexes. File contents, `core_file_meta`, receipts and record link tables are unchanged.
- `GET /api/v1/msg/media?projectId=…` returns the team and the latest 100 media messages, including signed previews, capture facts and the current record link. A denied card has only an opaque message ID and a no-access indicator.
- `POST /api/v1/msg/media?projectId=…` validates the sender, project, file ownership or resolved record and retry key. Creating the reference and its audit entry is atomic.
- `GET /api/v1/core/files/:id/download` permits a signed preview for an explicitly shared unlinked photo after checking project access again. Record permissions govern linked files.
- `GET /api/v1/ui/qr/resolve` supplies the existing scan lookup. The server repeats resolution on send and read.
- `modules/msg/index.js` registers the endpoints. `msg/access.js` checks project membership and navigation access. `msg/media.js` implements the thread, per-reader access and audited writes. `core/files/service.js` limits shared access to previews and shares the development signing fallback across file service instances.
- `scripts/permission-audit.mjs` checks the new routes against existing permissions. The existing navigation and files flags apply. `DB_CHANGES.md` and `CLS_FULLSTACK_STATUS.md` record the migration and route inventory.
- Both server tests in `tests/chat-media.test.js` passed. They cover GPS and time, duplicate delivery, conflicting retries, wrong project, session changes, unauthorized sends, link updates, redaction and denial of an earlier preview after linking. `tests/foundation-start.test.js` verifies 18 migrations.

## Screens and delivery

- `AppShell.jsx` passes the active project, actor and navigation handler. The all-projects view opens the first accessible project and names it in the header.
- `Chat.jsx` keeps the existing voice and text controls and uses the shared camera and scanner. Authenticated threads show real project members.
- `Thread.jsx` renders queued previews, server facts, scan cards, linked records and access denials. The list refreshes after delivery and every 30 seconds while open.
- `chat.css` sizes photos, the dark caption strip, card buttons and the four-line composer. The five phone destinations and centred Chat button are unchanged.
- `messages/media.js` queues the stamped JPEG and resolves scanned codes. `messages/outbox.js` submits references with the session owner and retry key.
- `files/upload.js` completes resumable Chat uploads through the existing IndexedDB queue. `api/client.js` forwards the owner header.
- `RecordFiles.jsx` lets an uploader explicitly share a linked project photo. `ScanPhotoSheet.jsx` accepts translated scanner labels. `messages/labels.js` supplies Telugu copy.
- `e2e/messages.spec.js` drives the camera file chooser with a synthetic site photo, decodes a QR image, queues a second photo offline, reconnects, links the first photo to a GRN and shares from the record.

The previous msg module only counted receipts. The new service stores media references. Existing local text and voice storage and encryption behaviour remain unchanged. There is no end-to-end encrypted messaging service here. Photo retries work in a signed-in session. Scanning needs a connection to check access. A user who could already view a photo may have saved it before its record permissions changed.

## Visual review

Keyboard checks on the development server at 360, 390, 768 and 1280 px followed camera, scan, message and voice in order. The buttons measured 44 × 44 px with visible focus outlines. Six lines of input scrolled inside the four-line box.

The first screenshots showed a queued image pushing the waiting label below the visible thread. Reserving space for the image fixed this at all four widths. The test now checks that the label is in the viewport. Both Chat and `e2e/home.spec.js` wait for the shared record images to load before disconnecting. The clean run passed with console error checks enabled.

The route check passed 66 tests. The final shell comparison against 018 matched 30 of 31 PNGs exactly. The only difference was a one-level pixel shade change in a two-pixel-wide area at the top right of Chat at 1280 px. No layout moved. The shell test writes images directly and has no Playwright snapshot baselines to replace. The authenticated gallery below covers photos, scanned cards, offline delivery, linked photos and record sharing across all four widths. The report accompanies the direct main update.


## Verification

- The migration check passed all 59 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The 019 test run passed 93 unit and integration tests and 141 browser tests. The focused run passed 18 browser tests.
- Phone checks use resized Chromium windows. Physical touch and native screen reader speech still need device testing.

## Screenshots

- [chatmedia-card-1280](fresh-ui/step-02-frame/chatmedia-card-1280.png)
- [chatmedia-card-360](fresh-ui/step-02-frame/chatmedia-card-360.png)
- [chatmedia-card-390](fresh-ui/step-02-frame/chatmedia-card-390.png)
- [chatmedia-card-768](fresh-ui/step-02-frame/chatmedia-card-768.png)
- [chatmedia-linked-1280](fresh-ui/step-02-frame/chatmedia-linked-1280.png)
- [chatmedia-linked-360](fresh-ui/step-02-frame/chatmedia-linked-360.png)
- [chatmedia-linked-390](fresh-ui/step-02-frame/chatmedia-linked-390.png)
- [chatmedia-linked-768](fresh-ui/step-02-frame/chatmedia-linked-768.png)
- [chatmedia-photo-1280](fresh-ui/step-02-frame/chatmedia-photo-1280.png)
- [chatmedia-photo-360](fresh-ui/step-02-frame/chatmedia-photo-360.png)
- [chatmedia-photo-390](fresh-ui/step-02-frame/chatmedia-photo-390.png)
- [chatmedia-photo-768](fresh-ui/step-02-frame/chatmedia-photo-768.png)
- [chatmedia-record-1280](fresh-ui/step-02-frame/chatmedia-record-1280.png)
- [chatmedia-record-360](fresh-ui/step-02-frame/chatmedia-record-360.png)
- [chatmedia-record-390](fresh-ui/step-02-frame/chatmedia-record-390.png)
- [chatmedia-record-768](fresh-ui/step-02-frame/chatmedia-record-768.png)
- [chatmedia-waiting-1280](fresh-ui/step-02-frame/chatmedia-waiting-1280.png)
- [chatmedia-waiting-360](fresh-ui/step-02-frame/chatmedia-waiting-360.png)
- [chatmedia-waiting-390](fresh-ui/step-02-frame/chatmedia-waiting-390.png)
- [chatmedia-waiting-768](fresh-ui/step-02-frame/chatmedia-waiting-768.png)

Visual approval: pending with the owner
