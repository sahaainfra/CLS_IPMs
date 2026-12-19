# 026 · Company Settings · Print and reports

## Database and services

- `migrations/20261219090000_core_print_settings.up.sql` adds two indexed version tables and the CORE_SIGNOFF workflow definition.
- `migrations/20261219090000_core_print_settings.down.sql` removes the new tables and only an unreferenced definition. Back up the version histories before rollback.
- `core_print_settings` stores paper, margin in mm, font, header colour, footer text, three tax visibility switches, logo file ID, Telugu label switch and effective date.
- `core_signoff_versions` stores the report key, three boxes with roles, people and deputies, an integer limit in paise and effective date.
- Both tables include ID, company ID, version, creation and update times and actors, and soft deletion. A change inserts a version and preserves the previous row.
- `wf_definitions` adds CORE_SIGNOFF version 1. The existing workflow owns the decision history, tasks, send-back cycles, audit and outbox.
- `core_setup_requests` reuses the existing per-company, per-user retry keys. Conflicting requests receive 409.

### API under /api/v1

| Method | Path | Behavior |
|---|---|---|
| GET | /core/print-settings | Return effective settings. Company managers also receive role and person options. |
| PUT | /core/print-settings | Validate settings and insert an audited company version. |
| PUT | /core/signoff-chains/:reportKey | Validate identities, roles, amount and date. Submit a proposal for independent review. |
| GET | /core/signoff-chains | Overlay approved versions on the seven defaults. Include permitted pending and scheduled information. |
| GET | /workflow/protocol | Show the proposed roles, people, deputies, limit and effective date to eligible reviewers. |
| POST | /core/report-signoffs | Use the effective settings and approved chain. Log each sample format with the sample key and its own retry key. |

The existing letterhead, file access, workflow action and download history endpoints are reused. The tab stays at `/admin/company-settings?tab=print` with core.settings.view and ff.core.p0103. The existing ff.core.setup and ff.workflow.protocol gates remain in place.

### Access and review decisions

I assigned core.company.manage to company-wide System Administrators. I mapped the Company Settings owner step to the IT Administrator because the demo has one System Administrator who submits changes. The Director reviews second. A scoped Director must hold the role on every active company project. The review uses a company-wide workflow scope and does not change project-specific approval rules.

The latest approved version whose effective date has arrived in India is used for new reports. Pending and future versions remain separate. The configured people, deputies and amount are reviewed policy data. A configured name alone cannot establish an approval. The actual names on a signed report still require the source document's approval history.

### Server tests

The two tests in `tests/core-report-signoff.test.js` passed against Express and a seeded database. Cases covered read access, forbidden writes, invalid dates and margins, idempotent settings, negative limits, duplicate proposals, spoofed reviewer names, refusal of self-approval and out-of-order decisions, completed and scheduled changes, preserved history, audit integrity and download records.

## Implementation files

- `src/server/modules/core/printSettings.js` provides settings, version selection, role validation and the company review resolver.
- `src/server/modules/core/reports.js` mounts the settings routes and applies the effective report configuration.
- `src/server/modules/core/setup.js` registers the sign-off resolver.
- `src/server/modules/registry.js` registers the two tables.
- `src/server/platform/workflow/chains.js` defines the two-step template matching the migration.
- `src/server/platform/workflow/repository.js` checks all-project coverage for company-wide reviewers.
- `src/server/platform/workflow/service.js` routes company policies through the resolver and returns proposal details.
- `src/shared/printDefaults.js` shares the default standard between the server and browser.
- `src/client/modules/core/CompanySettings.jsx` keeps the four existing tabs and delegates the print content.
- `src/client/modules/core/PrintSettings.jsx` renders the letterhead, setup list, seven chains, editors, review status and sample.
- `src/client/modules/core/printSettings.css` implements the desktop columns and phone cards using existing spacing and colour tokens.
- `src/client/modules/core/SetupPage.jsx` passes the active language to the tab.
- `src/client/modules/core/home/labels.js` adds Telugu tab and editor labels.
- `src/client/modules/workflow/labels.js` adds review terminology in English and Telugu.
- `src/client/platform/workdesk/ApprovalProtocol.jsx` displays proposed values before an approval decision.
- `src/client/platform/print/printStandard.js` resolves the page setup from current settings.
- `src/client/platform/print/useLetterhead.js` obtains authorized logo links.
- `src/client/platform/print/DownloadButtons.jsx` loads the company logo for PDF when available.
- `src/client/platform/print/ReportPhoneView.jsx` shows the configured footer.
- `src/client/platform/print/signOff.js` uses the server snapshot and applies Telugu sign-off labels when selected.
- `src/client/platform/print/toPdf.js` uses configured paper, margins, logo, header colour, tax fields and footer. Searchable Telugu phrases stay together.
- `src/client/platform/print/toXlsx.js` applies paper, margins and footer to each sheet.
- `e2e/core-pages.spec.js` verifies all seven types, both downloads, settings changes and submission for approval.
- `tests/foundation-start.test.js` updates startup and migration counts.
- `scripts/permission-audit.mjs` checks the new routes and management grant.
- `docs/erp/PERMISSION_BASELINE.json` records the company management permission.
- `docs/erp/DB_CHANGES.md` documents migration and rollback.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates the implementation and API inventory.

## Verification

- Fresh migration applied 24 migrations. Demo seed wrote 1,115 changes including audit entries, then zero. Upgrading a copy of the Prompt 025 database applied one migration and both seed runs wrote zero.
- Database integrity, foreign keys, checksums, audit chain and 59 migration tests passed. Database lint checked 62 tables. Permission audit checked 30 roles and 62 permissions.
- Lint, typecheck, production build and the JavaScript bundle budget passed.
- All 18 company browser checks passed at 360, 390, 768 and 1280 px including enlarged text, touch targets, overflow checks and console monitoring. The tests changed the settings through the API and checked the next paired download for a custom footer, hidden GSTIN, Telugu labels, page count and two log rows.
- The full run passed 98 unit and integration tests and 156 browser tests. The separate route run passed all 75 checks.

## Samples and scope

[Sample PDF](samples/026/sample-2026-12-19-all.pdf) · [Sample workbook](samples/026/sample-2026-12-19-all.xlsx)

The Director demo session generated the samples from Lakeview Residency and NH-44 Bridge Package. The combined value is ₹2,34,00,00,000. The one-page PDF and three-sheet workbook leave approval names blank for this aggregate report.

Page set-up is read-only on screen as specified. The management API supports A4 or A3, uniform margins of 5–25 mm and the existing Noto Sans family. The demo uses company initials because no logo image is linked. The reference images informed the layout while the approved text branding and five phone actions remain unchanged. No new package or page route was added. A deployed database still requires the migration.

## Screenshots

- [editor-1280](fresh-ui/026/editor-1280.png)
- [editor-360](fresh-ui/026/editor-360.png)
- [editor-390](fresh-ui/026/editor-390.png)
- [editor-768](fresh-ui/026/editor-768.png)
- [print-1280](fresh-ui/026/print-1280.png)
- [print-360](fresh-ui/026/print-360.png)
- [print-390](fresh-ui/026/print-390.png)
- [print-768](fresh-ui/026/print-768.png)

Visual approval: pending with the owner
