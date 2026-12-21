# 081 · Shift log and independent sign-off

On Lakeview Residency, open **Daily Equipment Log** as Harish M, choose TC-2 and capture the opening meter. Submit to Anitha R for verification. Ganesh P certifies and Ramesh P receives the notification. At NH-44 the corresponding accounts are Gopal K, Prasad N, Srinu M and Venkat S. These assignments and illustrative meter images belong only to the development fixture.

## Server

The shared migration `20261221080000_plant_shifts_rates.up.sql` and its down script add PLANTOP, FOREMAN and definition PLANT_LOG revision 1. The new permission `plant.log.approve` protects Log Verification. The existing `ff.plant.p1703`, `plant.log.create`, `plant.register.view`, file permissions and workflow protocol still apply. The new Approval Matrix view uses `workflow.definition.manage` and `ff.workflow.protocol`.

- `plant_shift_details` holds the operator, working, idle and breakdown time, reason, total and idle fuel, and slip against the numbered entry. An hour meter supplies working hours by subtraction. Kilometre meters use separate hours. The sum of working, idle and breakdown time must fit the available shift. Idle fuel cannot exceed total fuel.
- `plant_meter_photos` links separate opening and closing positions to the shared METER files. Opening evidence is mandatory on submission. Closing evidence is optional. Signed links use the existing file resolver. The server checks project, maker, purpose, file type and state.
- `POST /api/v1/plant/logs/:id/files` attaches evidence. `GET /api/v1/plant/logs/:id/history` returns the timeline, names, timestamps, photos and task information. POST and PUT on the existing entries/logs service save drafts. The submit action and workflow task actions handle attestation, review, return and certification.
- PLANT_LOG records actions through the existing workflow history, audit and final approval hook. The maker cannot review their own log. A verifier attempting certification receives 403 even with both roles. Certified records reject edits with 409. The PM notice has one stable ID, appears in personal work and is excluded from duties transferred during leave. Pre-existing approvals retain their original definition.

## Screens

- `EntryForm.jsx` puts the photo controls before the meter fields, shows live running and idle checks and uses the fixed phone action bar.
- `api.js` and `platform/files/upload.js` keep evidence with the signed-in user's IndexedDB draft. Reconnection replays the entry and files with stable keys. The operator explicitly submits after sync.
- `Operations.jsx` and `MeterPanels.jsx` show the sign-off chain on the record and in verification. `ApprovalProtocol.jsx` keeps the standard review features and accepts contextual button labels.
- `ApprovalMatrix.jsx` lists the installed Equipment log verification versions and uses the existing activation API. The repository had the definition API but no page at this path. There is one installed version. Authoring new workflow versions remains a migration responsibility.
- `index.js`, `labels.js` and `plant.css` register the page, Telugu labels and compact layout. The shared name and five phone navigation positions stay unchanged.

## Verification

A fresh database accepted all 70 migrations. Integrity and foreign keys passed, 173 tables passed database lint, and the permission audit covered 487 registered method and path pairs. Repeating the demo seed added zero rows. All 59 foundation checks passed. Lint, type checking, production build and bundle checks passed.

All 211 server and unit tests and 297 browser tests passed. The browser suite ran in two groups with extended timeouts, covering 111 general tests and 186 route checks. The nine machinery browser scenarios also passed in a separate run and are already counted in the route checks.

The referenced Step 07 design pictures were absent from the supplied attachments and workspace. The screens follow the written brief and existing workdesk design. Browser checks cover 360, 390, 768 and 1280 px, including XL text and 44 px targets. These are browser simulations, with camera fixtures in place of physical devices.

## Screenshots

- [Matrix 1280](fresh-ui/081/matrix-1280.png)
- [Matrix 360](fresh-ui/081/matrix-360.png)
- [Matrix 390](fresh-ui/081/matrix-390.png)
- [Matrix 768](fresh-ui/081/matrix-768.png)
- [Shift 1280](fresh-ui/081/shift-1280.png)
- [Shift 360](fresh-ui/081/shift-360.png)
- [Shift 390](fresh-ui/081/shift-390.png)
- [Shift 768](fresh-ui/081/shift-768.png)
- [Sign Off 1280](fresh-ui/081/sign-off-1280.png)
- [Sign Off 360](fresh-ui/081/sign-off-360.png)
- [Sign Off 390](fresh-ui/081/sign-off-390.png)
- [Sign Off 768](fresh-ui/081/sign-off-768.png)

Visual approval: pending with the owner
