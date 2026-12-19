# 025 · Company report and print standard

## Database and API

- `migrations/20261219080000_core_reports.up.sql` adds two indexed tables and seven default role chains. A company-specific chain takes precedence.
- `migrations/20261219080000_core_reports.down.sql` removes only the two new tables. Back up report history before rolling back.
- `core_signoff_chains` stores the report key, generator role, optional alternate, reviewer and authoriser. The seven keys are payroll, HR, items, purchase, projects, billing and finance.
- `core_report_signoffs` stores the report key, period, project, filters, generator, timestamp, approval and authorisation snapshots, optional file ID, filename, row count, request key, fingerprint and response. Each row doubles as the download log entry.
- Both tables have ID, company, created and updated timestamps and actors, soft deletion and version fields. The default roles apply across companies.

| Method | Route under /api/v1 | Behavior |
|---|---|---|
| GET | /core/letterhead | Signed-in users receive the company identity and tax fields. Bank data is excluded. |
| GET | /core/signoff-chains | Signed-in users receive role codes and designations from the role register. |
| POST | /core/report-signoffs | Check report and project access, resolve workflow names, save a snapshot and audit it atomically. |
| GET | /core/report-signoffs | Filter by reportKey, period or projectId. Ordinary users can retrieve their own permitted report records by key. |
| GET | /core/report-downloads | Company-wide log for System Administrators. |
| GET | /workflow/protocol/signoff | Include project and reviewer designations. Use the completed cycle's approvals and last authorisation. |

The service uses the existing ff.core.setup gate. Document sign-offs also pass through ff.workflow.protocol. The new core.report.downloads grant requires a company-wide SYSADM role. The company sample uses core.settings.view. Project figures require proj.project.view. The report permission map uses existing module permissions and must be extended when modules introduce their own export actions.

The server records the signed-in downloader separately from the document maker. It ignores supplied reviewer names. A single approved document uses its own completed workflow. Aggregate and pending reports retain blank signature spaces with role designations. The log records the server-authorized generation request. A browser cannot confirm whether the user kept a file. Replaying the same request returns its saved snapshot and a conflicting retry returns 409.

### Server tests

`tests/core-report-signoff.test.js` passed with signed-in Express clients. It checked letterhead fields, all seven defaults, real approvals, partial approval, blank aggregate names, a spoofed reviewer, denied access (403), an invalid count (422), incorrect project, retry behavior, filtered history, log counts and audit integrity.

## Files and implementation

- `src/server/modules/core/reports.js` implements the five core routes and reusable server letterhead and sign-off service.
- `src/server/modules/core/admin.js` uses the same company fields for settings.
- `src/server/modules/registry.js` registers both tables and the report routes.
- `src/server/platform/workflow/service.js` resolves the final approvers from workflow history.
- `src/shared/reportSignOff.js` supplies the three common sign-off entries and India time formatting.
- `src/client/modules/core/CompanySettings.jsx` reads live letterhead and role chains in the existing Print and reports tab.
- `src/client/modules/core/api/index.js` supports a letterhead-only read.
- `src/client/modules/core/home/labels.js` adds Telugu report and download labels.
- `src/client/platform/print/useLetterhead.js` limits the fallback to the supplied company name.
- `src/client/platform/print/reportDocument.js` normalizes paper, orientation, columns and the project sample.
- `src/client/platform/print/signOff.js` prepares the dated filename and requests the authoritative sign-off.
- `src/client/platform/print/DownloadButtons.jsx` keeps a retry key per format and avoids repeating a successful first download.
- `src/client/platform/print/ReportPhoneView.jsx` shows report context, row cards, totals, notes and sign-off details.
- `src/client/platform/workdesk/admin.css` keeps phone downloads above the five navigation buttons.
- `src/client/platform/print/toXlsx.js` extends the stored ZIP workbook with letterhead fields, print margins, page orientation and standard colours.
- `src/client/platform/print/toPdf.js` replaces page images with searchable PDF text, repeated headings and final-page signatures.
- `src/client/platform/print/reportFonts.js` loads local fonts when generating PDF.
- `src/client/platform/print/fonts/` contains Telugu and Devanagari TrueType fonts and their SIL licenses. These are the installed Fontsource 400 normal fonts unpacked from WOFF with FontTools. Full Indic fonts prevent lost compound glyphs.
- `package.json` adds the two named PDF dependencies that were missing. Fontkit is pinned to 1.1.1.
- `package-lock.json` locks their dependency tree.
- `vite.config.js` splits Fontkit's prebuilt stream utilities into a second lazy chunk. Recheck the boundary on a Fontkit upgrade.
- `scripts/permission-audit.mjs` checks the five endpoints, report permissions and default chain count.
- `tests/foundation-start.test.js` checks startup and the new migration count.
- `src/client/platform/print/__tests__/reports.test.js` checks actual PDF output with Poppler alongside ZIP and sign-off checks.
- `e2e/core-pages.spec.js` verifies previews and downloads with both restricted and Director sessions against seeded servers.
- `docs/erp/PERMISSION_BASELINE.json` grants download-log access.
- `docs/erp/DB_CHANGES.md` records migration and rollback scope.
- `docs/erp/CLS_FULLSTACK_STATUS.md` updates the endpoint and table inventory.

The existing printStandard.js already contained the requested page rules, palette and seven fallback chains. The shared frame and text branding are unchanged.

## Verification

- A fresh database applied all 23 migrations. The first demo seed wrote 1,115 changes including audit records. The second wrote zero.
- A copy of the Prompt 024 database applied only the new migration. Both seed runs wrote zero changes. Integrity, foreign keys, migration checksums and the audit chain passed.
- Database lint checked 60 tables. Permission audit covered 61 permissions and 30 roles. All 59 migration and foundation checks passed.
- Lint, typecheck, production build and bundle budget passed. The largest JavaScript chunk was 424,880 bytes against the 500,000-byte limit.
- The clean full run passed 97 unit and integration tests and 153 browser tests. The separate route run passed all 75 checks. The focused company run passed 15 tests. A mobile menu timeout in the first full run did not recur in either rerun.
- The four-page PDF test checked page numbers, approval markings, repeated titles and final-page-only signatures. Visual inspection caught an incomplete Telugu word during initial font subsetting. A second rendering with full Indic fonts displayed the complete address. The final file also passed text extraction in both Indian scripts.
- The workbook reopened with three sheets, a frozen header at A5, numeric totals and landscape print settings. Both formats show ₹2,34,00,00,000 across the two projects.
- Screen checks covered 360, 390, 768 and 1280 px, enlarged text, 44 px buttons, horizontal overflow and console errors.

## Samples and limits

[Excel workbook](samples/025/project-register-2026-12-19-all.xlsx) · [PDF register](samples/025/project-register-2026-12-19-all.pdf)

These files came from the seeded Director session after the multilingual address test. They are aggregate examples marked NOT APPROVED. The demo company has initials and no linked logo file. The permission checks preserve restricted project figures. A deployment still needs to apply the migration. Editing role chains and configuring named substitutes are outside this prompt.

## Screenshots

- [preview-1280](fresh-ui/025/preview-1280.png)
- [preview-360](fresh-ui/025/preview-360.png)
- [preview-390](fresh-ui/025/preview-390.png)
- [preview-768](fresh-ui/025/preview-768.png)
- [print-1280](fresh-ui/025/print-1280.png)
- [print-360](fresh-ui/025/print-360.png)
- [print-390](fresh-ui/025/print-390.png)
- [print-768](fresh-ui/025/print-768.png)

Visual approval: pending with the owner
