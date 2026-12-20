# CLS Infra ERP · 049 · ID proofs, expiry and selfie punches

## Database and services

- `20261220030000_hr_documents_punch.up.sql` adds the three tables below and imports existing employee file links.
- `hr_employee_documents` links a staff member or worker to an ID_PROOF file with a check state, optional valid_to and reviewer. The previous profile checklist alone had no file reference.
- `hr_site_fences` holds a centre in integer microdegrees and radius in metres for each project.
- `hr_punch_evidence` links an attendance event to GPS, accuracy, phone time, the server boundary decision, consent and a unique selfie when required.
- `core_photo_purposes` adds ATTENDANCE. Existing core file storage and record links enforce ownership and project restrictions.
- `hr_expiries` supplies staff documents, licences and certifications. The expiry service merges dated proofs and excludes rejected files.
- `20261220030000_hr_documents_punch.down.sql` removes the new evidence, fence and review tables. Export them before rollback. Files and punch events remain.

## Routes

- `POST /api/v1/core/files/uploads` starts a resumable upload. ID proof names are suppressed.
- `POST /api/v1/core/record-files` links proof files to the person and starts review in the same transaction.
- `GET /api/v1/hr/employees/:id` returns check states and allowed decisions.
- `GET /api/v1/hr/workers/:id` returns equivalent worker details.
- `POST /api/v1/hr/employees/:id/documents/:docId/verify` accepts VERIFIED or REJECTED for staff and workers. The new hr.document.verify permission covers HR Manager and HR and Payroll Officer. Uploaders cannot review their own files.
- `GET /api/v1/hr/expiry?days=30&projectId=LVR-A` returns due and expired records with server states.
- `GET /api/v1/hr/home` shares the expiry query and returns missing ID totals.
- `GET /api/v1/hr/punch` supplies the permitted site, fence and previous punch.
- `POST /api/v1/hr/punch` checks GPS, phone time, consent, selfie ownership and retry key. The server saves outside punches with the outside flag.

Writes use the existing audit chain and the HR module flag ff.hr.p0701.

## Verification

API tests cover uploader denial, second-person review, expiry, missing consent, server calculation despite a conflicting phone flag, and a repeated offline request. Browser tests upload a sample image, review it under another account, and reconnect after an offline punch.

A clean migration applied 43 migrations. Database lint checked 94 tables. Integrity, foreign keys and audit chains passed. The seed wrote 7,664 rows including audit on its first run and zero on replay. The permission audit checked 30 roles and 75 permissions. All 59 foundation checks passed.

Lint, typecheck, production build, bundle limits and the full-stack smoke walk passed. npm test passed 132 unit and integration tests and 228 browser tests. Separate reruns passed 120 route tests and 87 HR tests on mobile, tablet and desktop. The layout checks include enlarged text and 44 px touch targets.

## Screens and limits

The directory, Employee 360 and Workers Register show four marks. Missing proofs open Scan · Photo with the person and kind selected. Staff and HR groups due and expired records by type. Punch In/Out shows a site boundary diagram, consent, selfie preview and a large action. The consent text explains that the photo is saved.

The demo uses sample 250 m circles at Lakeview (17.40, 78.48) and NH-44 (15.83, 78.05). Replace them with verified site data before operational use. Tests used simulated GPS and an image fixture. The phone supplies coordinates, so the distance check cannot establish device authenticity.

Legacy demo marks have no original scans unless a file was already linked. No numbers were invented. The application does not collect full Aadhaar or bank numbers in these forms. File names and captions are hidden for ID proofs. Authorized reviewers can still see the original image.

### Client files

- `Employees.jsx` adds proof expiry and review controls.
- `people.js` converts review states to marks.
- `home/HrHomePage.jsx` groups expiring proofs with the existing alerts.
- `PunchPage.jsx` captures location, consent and evidence.
- `PunchPages.jsx` shows outside status on recent events.
- `hr.css` sizes the boundary diagram and action.
- `home/labels.js` and `files/labels.js` supply Telugu labels.
- `camera.js` shares browser geolocation.
- `upload.js` and `syncQueue.js` replay punches by owner, time and request key.
- `RecordFiles.jsx` separates pending punches from ordinary attachments.

## Screenshots

- Checklist · [360 px](fresh-ui/21-hr/049-checklist-360.png) · [390 px](fresh-ui/21-hr/049-checklist-390.png) · [768 px](fresh-ui/21-hr/049-checklist-768.png) · [1280 px](fresh-ui/21-hr/049-checklist-1280.png)
- Expiry · [360 px](fresh-ui/21-hr/049-expiry-360.png) · [390 px](fresh-ui/21-hr/049-expiry-390.png) · [768 px](fresh-ui/21-hr/049-expiry-768.png) · [1280 px](fresh-ui/21-hr/049-expiry-1280.png)
- Home · [360 px](fresh-ui/21-hr/049-home-360.png) · [390 px](fresh-ui/21-hr/049-home-390.png) · [768 px](fresh-ui/21-hr/049-home-768.png) · [1280 px](fresh-ui/21-hr/049-home-1280.png)
- Punch · [360 px](fresh-ui/21-hr/049-punch-360.png) · [390 px](fresh-ui/21-hr/049-punch-390.png) · [768 px](fresh-ui/21-hr/049-punch-768.png) · [1280 px](fresh-ui/21-hr/049-punch-1280.png)
- Workers · [360 px](fresh-ui/21-hr/049-workers-360.png) · [390 px](fresh-ui/21-hr/049-workers-390.png) · [768 px](fresh-ui/21-hr/049-workers-768.png) · [1280 px](fresh-ui/21-hr/049-workers-1280.png)

Visual approval: pending with the owner
