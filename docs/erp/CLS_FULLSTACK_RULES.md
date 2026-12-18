
### 1. One prompt, one part, both ends

- Each prompt has two parts, in this order: **Back end (do this first)**, then **Screens**. Finish both, run the checks, then stop.
- **Look first, then build only what is missing.** This codebase may already have the server module (in `sahaainfra/ERP_SAP-CLS` it is `src/server/modules/<module>/`). If a table, route, rule or permission already exists, use it and extend it. Never build a second copy of something that exists. If the module is not there at all, create it with the same layout as section 3.
- **Already built the screens of this part with the older front-end-only prompt?** Keep them. Compare them with the Screens section, fix only the gaps, and do the Back end section in full. Nothing that works is rebuilt.
- Wherever the Screens section says a figure shows "—", "needs a server change", "worked out on the client" or "counted on the client", use the field or endpoint that the Back end section of the same prompt adds instead. The old "Needs a server change" lists are now done inside the prompts.
- When unsure, take the safer option and write it in the report. Never guess a business rule: ask in the report.

### 2. Database (SQLite now, PostgreSQL ready)

- Migrations only, in `migrations/`: `<14-digit UTC timestamp>_<module>_<what>.up.sql` and `.down.sql`. The id is always later than the last one. `npm run migration:new -- <name>` makes an empty pair where the script exists.
- **Additive and idempotent:** `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `INSERT OR IGNORE`, `ALTER TABLE … ADD COLUMN` for a new column. Never drop, rename or retype an existing table or column, and never edit a migration that has already run. Existing data must keep working: a new column is nullable or has a default.
- The down script removes exactly what the up script added.
- Standard columns on every business table: `id`, `company_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at` (soft delete), and `version` for rows that are edited. Money and quantities are INTEGER (money in paise; quantity in thousandths), never REAL. Every foreign key has an index. A numbered document has `doc_no` with a unique key on `(company_id, doc_no)` and gets its number from the number series (prompt 007).
- PostgreSQL-ready SQL: standard types (`INTEGER`, `TEXT`, `BIGINT`), ISO dates as TEXT `YYYY-MM-DD` and times as ISO 8601 UTC, no SQLite-only functions in new queries (write dates from code, not `datetime('now')`), `TRUE/FALSE` stored as 1/0.
- Add one row to `docs/erp/DB_CHANGES.md` per migration and run `npm run erp:db-baseline` where the script exists.
- Tables belong to one module and start with its code (`bud_`, `plan_`, `core_` …). Another module reads them through that module's service or events, never writes into them.

### 3. Server API

- Express 5 routers under `/api/v1/<module>/…`. Layout per module: `src/server/modules/<module>/index.js` (mount, flag gate, events), `routes.js`, `validators.js` (one `parseX()` per request body or query), a service file per area (business rules), `repository.js` (SQL). Register a new module in `src/server/modules/registry.js`.
- Every request: signed-in user (`req.actor`), feature flag gate of the part, **permission check in the service**, project scope check (a user sees only projects they are allowed), validation with clear messages (422), not found (404), no right (403).
- Answers are JSON `{ data }`; lists are `{ data, page: { page, size, total } }` with search, filter, sort and page in the query. Writes that create a record use the `idempotent` or `idempotentRequired` middleware (Idempotency-Key header).
- Every write records an audit entry (who, when, old and new values) with the shared audit (`writeAudit` in `src/server/platform/audit/`) and, where other modules care, an event (`eventTypes.define` + outbox).
- No business rule only on the screen. If the screen checks it, the server checks it again.
- Times are stored in UTC and shown in Asia/Kolkata (IST).

### 4. Permissions and feature flags

- A new action gets a permission key `<module>.<object>.<action>` added to `docs/erp/PERMISSION_BASELINE.json` and the authz registry, granted to the roles named in the prompt. Run `npm run erp:permission-audit`.
- A new page or feature gets a feature flag `ff.<module>.<part>` with a default row seeded by migration (OFF in staging and production, ON in development and test) and turned ON for the demo company. Update `docs/erp/FLAGS.md` with its generator where it exists.
- **Every flag that a step's screens need is ON in development and for the demo company** (prompt 002 does this for Steps 1 to 14). A screen that loads but shows "not enabled" counts as a failed prompt.

### 5. Shared patterns (built once in Step 00, used the same way everywhere)

- **Approval protocol** (prompt 004): every document records who **generated** it (name, role, date). It then goes through the chain for its type, as data: **Project Manager → Finance (Accounts Manager) → Project Director → Director** at ₹50 crore or more, unless the prompt names another chain. Each step can **Approve** or **Send back with a remark** (remark compulsory). A send-back returns the document to the person who generated it; when they send it again a new **cycle** starts at the first step. Every action is kept in the history: step, person, role, action, remark, date and time, cycle. The same API and the same screen part (`ApprovalProtocol`) are used by every module. Chains are workflow definition versions (data), never hard-coded `if` statements.
- **Revision mode** (prompt 005): the first approved version is **Rev 0**. A change after approval is a new revision (Rev 1, Rev 2 …) with a reason type, a reason and attachments. Only one revision is open at a time. It goes through the approval protocol. When approved it is **in force** and the one before shows **Superseded by Rev n**. History and compare of any two revisions come from the server.
- **Budget gate** (built in Step 12, prompt 13): planning, material allocation, purchase requests, purchase orders and work orders are checked on the server against the approved budget revision in force, by WBS code, cost code, item and quantity. A line not in the budget or over it is **blocked**, with the answer naming the revision in force and any revision waiting, so the screen can offer **Start a revision**.
- **Files and site photos** (prompt 006): one upload API, files linked to any record, photos keep taken-at time, GPS, purpose and the record they belong to. Offline photos sync later through the same API.
- **Number series** (prompt 007): every document number and item or machine code comes from the server's number series, never from the screen.
- **Module home** (prompt 008): every module dashboard reads one server endpoint `GET /api/v1/<module>/home?projectId=` with tiles, work list, chips and chart, counted on the server.
- **Reports** (Step 3, prompts 04 and 05): every report reads its data from a server report endpoint, the screen builds Excel and PDF with the shared print kit, the server logs every download and keeps the sign-off record (Generated by, Approved by, Authorised by).

### 6. Demo data

- Two demo projects in every module: **Lakeview Residency, Hyderabad (`LVR-A`, ₹148 Cr)** and **NH-44 Bridge Package, Kurnool (`NH44-B`, ₹86 Cr)**. Company name: **CLS Infra**.
- Demo rows live in `seeds/demo/` (one file per module, added to `moduleRows` in `seeds/demo/two-projects.js`), load only when `ERP_DEMO_SEED=true`, never in staging or production, go through the module's service so rules and audit run, and are idempotent (fixed codes; a second run inserts nothing). The figures in each prompt are the figures to seed; they agree across steps.
- No real GSTIN, PAN, bank account, IFSC, Aadhaar or phone number in demo data.

### 7. Screens (unchanged owner rules)

- One shared kit `src/client/platform/workdesk/`. Agentic Work Management style. Each module has its own dashboard, described in `src/client/modules/<module>/home/homeConfig.js`.
- Colour: light blue `brand.primary` #8AB6EE with light grey and dark navy `text.on-primary` words. Tokens only; no hard-coded colours, text or date formats. Labels in the translation files (English and Telugu).
- **Mobile is compulsory.** Phone first: 360, 390, 768, then 1280 px. No sideways scroll, touch targets 44 px or more. Phone bottom bar: Home, My work, the big **Scan · Photo** button, Chat, Menu. Photo and chat matter: site photo proofs for material receipts, invoices, ID proofs, security and progress.
- Every report has Excel and PDF in the one company format and ends with **Generated by / Approved by / Authorised by** (name, designation, date and time, signature).
- Pages keep their path, permission and flag in `src/client/modules/<module>/index.js`. A new page gets a route, a permission and a flag there.
- Screens call the server through the module's API file. No page invents data: loading shows skeletons, empty shows a short message, errors show Try again.

### 7a. Page patterns (from the older RULES.md, unchanged)

- **List page:** on 1024 px and wider, `WorkList` on the left and `DetailPanel` on the right, like Agentic Work Management. On a phone, rows become cards; tapping a card opens the record. Search, filters, sort and page live in the address.
- **Record page:** `PageHeader` with the record name and status word, key facts two per row on a phone, `StepBar` when the record moves through steps, then sections or tabs. Main action at the top on desktop, in the sticky `PhoneActionBar` on a phone.
- **Form page:** short sections, one column on a phone and two from 900 px. Save button at least 48 px high. Validation runs on the server too (422 answers shown beside the field).
- **Board, matrix or Gantt:** stays a board or table (`data-no-cards`) in its own scroll box. On a phone, a Move menu instead of drag.
- **Settings page:** sections, each with a one-line description.
- Use existing parts where they fit: `PageHeader`, `KpiRow`, `Card`, `StatusBadge`, `ListReport`, `ObjectPage`, `EmptyState`, `Skeleton`, `Chart`. Do not copy the kit's CSS into a module or make look-alike components.
- Phone rules M-01 to M-10 and desktop rules D-01 to D-06 in `docs/erp/UI_V3_DESIGN_AND_MOBILE_STANDARD.md` are a must.
- Lint rules `erp/no-hardcoded-color`, `erp/no-hardcoded-text`, `erp/no-local-date-format` stay on.

### 7b. Photo, scan and chat (every step)

Site photos are central. Photos taken on site (material receipt, invoices, ID proof, gate entry, inspections, progress, incidents, meters) use the existing parts `PhotoField` and `QrScanField` (`src/client/platform/forms/capture.jsx`), `compressImage` with time and GPS stamp (`src/client/platform/device/camera.js`), `uploadFile` (`src/client/platform/files/upload.js`), the offline queue (`src/client/platform/device/syncQueue.js`) and `CodeScanner.jsx`. On the server they go through the record-files and photo API of prompt 006, so the time, GPS, purpose and record link are kept with the file.

### 7c. Screenshot preview (every prompt with screens)

Take screenshots of each screen you changed at 360 × 740, 390 × 844 and 1280 × 800, save them in `audit-reports/fresh-ui/<step>/`, and put them in the pull request description, so the owner can see the progress without running the app.

### 7d. This file replaces the older RULES.md

The older front-end-only `RULES.md` said "database and server stay as they are". That rule is gone. Where any older text, README or prompt says no migration, no new API, "UI only", "list it under Needs a server change" or "do not build", this file wins: build the server part in the same prompt.

### 8. Tests and checks (every prompt)

- Server tests in `tests/<module>-<part>.test.js` (Node test runner) for every new route: happy path, validation error (422), no permission (403), wrong project (403 or 404), and each business rule named in the prompt, including the approval cycle and send-back where the prompt has them.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run erp:route-check`, and when the prompt changed the database: `npm run migrate`, `npm run erp:migration-check`, `npm run erp:db-lint`, `npm run erp:permission-audit`. Then the prompt's Playwright spec on the `mobile`, `tablet` and `desktop` projects with `noOverflow`, `bigEnough` and `everySize` from `e2e/cls-page-helpers.js`. If a script does not exist in this codebase, say so in the report and run the nearest one.
- Screenshots of every changed screen at 360 × 740, 390 × 844 and 1280 × 800 in `audit-reports/fresh-ui/<prompt number>/`, also in the pull request description.

### 9. Report at the end of every prompt

1. Back end: migrations (file names), tables and columns added, routes added (method and path), permissions and flags added, rules enforced, events.
2. Screens: files changed, one line each.
3. Check outputs and test counts.
4. Anything you could not do, and why.
5. Screenshots at 360 and 1280 px.
6. The last line: **"Visual approval: pending with the owner"** (for a prompt with no screens: "Visual approval: not needed for this prompt (no screens)").
