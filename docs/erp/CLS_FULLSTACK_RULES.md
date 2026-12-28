### 1. One prompt, one part, both ends

- Each prompt has two parts, in this order: **Back end (do this first)**, then **Screens**. Finish both, run the checks, then stop.
- **Look first, then build only what is missing.** This codebase may already have the server module (`src/server/modules/<module>/`; in CLS_IPMs see `docs/erp/NAMES_MAP.md`). If a table, route, rule or permission already exists, use it and extend it. Never build a second copy of something that exists. If the module is not there at all, create it with the same layout as section 3.
- **Already built the screens of this part with the older front-end-only prompt?** Keep them. Compare them with the Screens section, fix only the gaps, and do the Back end section in full. Nothing that works is rebuilt.
- Wherever the Screens section says a figure shows "—", "needs a server change", "worked out on the client" or "counted on the client", use the field or endpoint that the Back end section of the same prompt adds instead. The old "Needs a server change" lists are now done inside the prompts.
- When unsure, take the safer option and write it in the report. Never guess a business rule: ask in the report.

### 2. Database (SQLite now, PostgreSQL ready)

- Migrations only, in `migrations/`: `<14-digit UTC timestamp>_<module>_<what>.up.sql` and `.down.sql`. The id is always later than the last one. `npm run migration:new -- <name>` makes an empty pair where the script exists.
- **Additive and idempotent:** `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `INSERT OR IGNORE`, `ALTER TABLE … ADD COLUMN` for a new column. Never drop, rename or retype an existing table or column, and never edit a migration that has already run. Existing data must keep working: a new column is nullable or has a default.
- The down script removes exactly what the up script added.
- Standard columns on every table (`npm run erp:db-lint` checks all eight, logs and queues included): `id`, `company_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at` (soft delete) and `version`. Money and quantities are INTEGER (money in paise; quantity in thousandths), never REAL. Every foreign key has an index. A numbered document has `doc_no` with a unique key on `(company_id, doc_no)` and gets its number from the number series (prompt 007).
- PostgreSQL-ready SQL: standard types (`INTEGER`, `TEXT`, `BIGINT`), ISO dates as TEXT `YYYY-MM-DD` and times as ISO 8601 UTC, no SQLite-only functions in new queries (write dates from code, not `datetime('now')`), `TRUE/FALSE` stored as 1/0.
- Add one row to `docs/erp/DB_CHANGES.md` per migration and run `npm run erp:db-baseline` where the script exists.
- Tables belong to one module and start with its code (`bud_`, `plan_`, `core_` …). Another module reads them through that module's service or events, never writes into them.

### 3. Server API

- Express 5 routers under `/api/v1/<module>/…`. Layout per module: `src/server/modules/<module>/index.js` (mount, flag gate, events), `routes.js`, `validators.js` (one `parseX()` per request body or query), a service file per area (business rules), `repository.js` (SQL). Register a new module in `src/server/modules/registry.js`.
- Every request: signed-in user (`req.actor`), feature flag gate of the part, **permission check in the service**, project scope check (a user sees only projects they are allowed), validation with clear messages (422), not found (404), no right (403).
- Answers are JSON `{ data }`; lists are `{ data, page: { page, size, total } }` with search, filter, sort and page in the query. Writes that create a record use the `idempotent` or `idempotentRequired` helper (Idempotency-Key header; prompt 051D).
- Every write records an audit entry (who, when, old and new values) with the shared audit (`writeAudit` in `src/server/platform/audit/`) and, where other modules care, an event (`eventTypes.define` and `emit` of prompt 051D, on `wf_outbox`); a money step also writes `core_posting_queue` (051D).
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
- **Owner's standing rule (19 Dec 2026): every module gets its own separate dashboard**, with its own prompt and its own screen, and that dashboard shows the budget alongside the comparison: budget, committed (work orders or purchase orders), actual (measured, received or billed), balance and variance, with the words Within budget, Close to budget, Over budget and Not in the approved budget. Every new step follows this.
- **Owner's standing rule (19 Dec 2026): every money event maps into Accounts by itself.** Each module emits a posting event for every money step (bill, each deduction, tax, retention, advance, recovery, payment) with project, WBS, budget line, cost code, party, source document, amount in paise and the tax split, kept in a posting queue until the Accounts module (Step 23) reads it; nothing is typed twice in Accounts.
- **Owner's standing rule (19 Dec 2026): site entry works offline.** Every site-facing phone screen (measurements, receipts, issues and returns, labour counts, inspections, photos) saves on the phone without signal and syncs later through prompt 019's queue with an idempotency key; photos keep their taken-at time and GPS; when the record changed on the server meanwhile, the person sees both versions side by side and chooses; an approved record is never changed from a phone.
- Colour: light blue `brand.primary` #8AB6EE with light grey and dark navy `text.on-primary` words. Tokens only; no hard-coded colours, text or date formats. Labels in the translation files (English and Telugu).
- **Mobile is compulsory.** Phone first: 360, 390, 768, then 1280 px. No sideways page scroll. Use 44 px touch targets on phones, tablets and coarse pointers. Phone bottom bar: **Home, My work, Chat (middle), My day, More**; Scan · Photo is the camera icon in the top bar. Phone screens are compact (section 7e). Photo and chat matter: site photo proofs for material receipts, invoices, ID proofs, security and progress.
- Every report has Excel and PDF in the one company format and ends with **Generated by / Approved by / Authorised by** (name, designation, date and time, signature).
- Pages keep their path, permission and flag in `src/client/modules/<module>/index.js`. A new page gets a route, a permission and a flag there.
- Screens call the server through the module's API file. No page invents data: loading shows skeletons, empty shows a short message, errors show Try again.

### 7a. Page patterns for both layouts

- **List page:** on 1024 px and wider, `WorkList` on the left and `DetailPanel` on the right, like Agentic Work Management. On a phone, rows become compact rows inside one card (section 7e); tapping a row opens the record. Search, filters, sort and page live in the address.
- **Record page:** `PageHeader` with the record name and status word, key facts two per row on a phone, `StepBar` when the record moves through steps, then sections or tabs. Main action at the top on desktop, in the sticky `PhoneActionBar` on a phone.
- **Form page:** short sections, two short fields together or one long field per phone row and three or four columns on desktop. Save follows section 7e. Validation runs on the server too (422 answers shown beside the field).
- Follow section 7e for the shared header, toolbar, single project choice, scrolling tabs, money figures, expandable trees, forms and action placement. The same controls and actions are available in both layouts.
- **Board, matrix or Gantt:** stays a board or table (`data-no-cards`) in its own scroll box. On a phone, a Move menu instead of drag.
- **Settings page:** sections, each with a one-line description.
- Use existing parts where they fit: `PageHeader`, `KpiRow`, `Card`, `StatusBadge`, `ListReport`, `ObjectPage`, `EmptyState`, `Skeleton`, `Chart`. Do not copy the kit's CSS into a module or make look-alike components.
- Phone rules M-01 to M-10 and desktop rules D-01 to D-06 in `docs/erp/UI_V3_DESIGN_AND_MOBILE_STANDARD.md` are a must.
- Lint rules `erp/no-hardcoded-color`, `erp/no-hardcoded-text`, `erp/no-local-date-format` stay on.

### 7b. Photo, scan and chat (every step)

Site photos are central. Photos taken on site (material receipt, invoices, ID proof, gate entry, inspections, progress, incidents, meters) use the existing parts `PhotoField` and `QrScanField` (`src/client/platform/forms/capture.jsx`), `compressImage` with time and GPS stamp (`src/client/platform/device/camera.js`), `uploadFile` (`src/client/platform/files/upload.js`), the offline queue (`src/client/platform/device/syncQueue.js`) and `CodeScanner.jsx`. On the server they go through the record-files and photo API of prompt 006, so the time, GPS, purpose and record link are kept with the file.

### 7c. Screenshot preview (every prompt with screens)

Capture each changed screen at 360 × 740, 390 × 844, 768 × 1024 and 1280 × 800 in both layouts and both English and Telugu. Save under `audit-reports/fresh-ui/<step>/`, inspect the images and link them from the report and any pull request. Run compact-layout, app-frame, workdesk-kit and density. Probe the 44 px touch area with elementFromPoint at each edge, including coarse pointers. Verify drawn heights of at most 40/48 px on touch devices and 28–34/36–42 px on mouse desktops. Text areas, photo and scan capture areas and the bottom bar are exempt from the drawn control limits. Use the specific row, navigation and tile measurements in 7e.

### 7e. Compact and Comfortable layouts and the five-place bottom bar

- **Bottom bar** (phone, below 768 px), five places in this order: **Home**, **My work**, **Chat** in the middle (a raised round light blue button, 48 px, navy message icon, unread badge, label "Chat"), **My day**, **More** (opens the phone menu). Bar 60 px plus the safe area, white, thin top border; icons 22 px; labels 10.5 to 11 px; the current place in blue. The same five places for every role (`nav.bottomBar`, prompt 016).
- **Scan · Photo** is no longer in the bottom bar. On a phone it is the **camera icon in the top bar** (between search and the bell) and opens the same Scan · Photo sheet (prompt 017). It is also the camera button in the Chat write bar (prompt 019) and a row at the top of More. Wherever a prompt says "the Scan · Photo button" or "the bottom bar's Scan · Photo" on a phone, use this top-bar camera icon. The desktop top bar keeps its Scan · Photo button (prompt 015).
- **My day** (`/my-day`, prompt 016): the person's own day on one page: attendance punch where their role punches (prompt 049), tasks and approvals due today, today's site visits and inspections, photos to take or still waiting to upload, and the module "My day" lists where a module has one (for example Stores, `/api/v1/inv/my-day`, prompt 191).
- **More:** the full phone menu (prompt 016) with Settings, Help and Sign out at the bottom. The menu button in the header opens the same menu.

#### Two layouts for every module

This standard takes precedence over conflicting sizes in later prompts. Compact is the default. Each person may choose Comfortable in Account or My profile. Use the same content, order and components for both. Map old XL to Comfortable. Save a new choice as density with normal text size, using the existing per-person cache when sync is disabled.

| Item | Compact, desktop (1024 px and up, mouse) | Compact, phone and tablet | Comfortable, desktop | Comfortable, phone and tablet |
|---|---|---|---|---|
| Button, select, input | 32 px | 36 px drawn (40 px for the main action in the phone action bar); touch area 44 px | 40 px | 44 px (48 px main action) |
| Small button, tab, chip | 28 px | 32 px drawn; touch area 44 px | 36 px | 40 px drawn; touch area 44 px |
| Top bar | 48 px | 48 px | 48 px | 48 px |
| Heading band | 62 px (56 px from 700 px) | 50 px on a phone, 56 px on a tablet | 62 px | 50 px on a phone, 56 px on a tablet |
| Section bar that opens and closes | 40 px | 40 px drawn; touch area 44 px | 44 px | 44 px |
| Page title / section title | 23 / 14 px | 21 / 14 px (20 px up to 375 px, 23 px from 700 px) | 23 / 16 px | 21 / 16 px |
| Body / detail text | 13 / 12 px | 13 / 12 px (input text 16 px) | 15 / 13 px | 15 / 13 px (input text 16 px) |
| Key-figure tile | 52 to 56 px | about 46 px, three across at 360 px | about 64 px | about 58 px, two across |
| List or table row | 32 to 36 px | 52 to 60 px, two lines | 44 px | 68 to 76 px |
| Gap / card padding / corner | 8 / 10 / 8 px | 6 / 8 / 8 px | 10 / 14 / 10 px | 8 / 10 / 10 px |
| Side bar | 224 px wide, items 32 px | drawer, items 44 px | 248 px, items 38 px | drawer, items 52 px |

The approved light blue screen is in `docs/erp/design-d/`. Every page and pop-up follows it: one heading band of a fixed height with the logo, title and action on one centre line, grey tab strips with a white choice, light blue section bars with an arrow, and white cards. In tables words stand left and figures with their headings stand right: give both cells the class `num` (see `platform/workdesk/figures.js`). `e2e/design-audit.spec.js` measures this on every registered path.

Take sizes only from `src/client/platform/layout.css`. Coarse pointers always get 44 px touch areas. Primary and secondary controls have equal height and use colour for emphasis. Comfortable text wraps. Never clip English or Telugu labels. Preserve safe areas.

- Use one PageHeader with Back, a title that doubles as any page switch, status, and the parent module on desktop. Limit desktop actions to one primary and one secondary. Keep one icon on phones. Put extras under More with touch, mouse and keyboard access. Limit PhoneActionBar to two adjacent buttons.
- Choose projects in the top bar. Only a single-project view under Both projects adds a 28–32 px select in the header. Never repeat project chips in the body.
- Put search, up to two filters and tabs in one desktop toolbar. On phones pair search with a filter button, an active dot and a sheet for status, sorting and grouping. Scroll chips and tabs sideways in their own row and reveal the selection.
- Keep KPIs in one desktop strip. Use three columns on compact phones and two on comfortable phones. Abbreviate rupees only on phone tiles and provide the full figure on tap and in the accessible name. Keep full values on desktop, in records, tables and print.
- On phones use two-line rows with dividers and one right-hand status in a shared card. Use sticky table headings and indented expandable tree rows on desktop. Avoid nested cards. Pair labels with values. Put short fields in pairs on phones and other fields across the full row. Use three or four columns where they fit on desktop.
- At 360 × 740 start lists within 200/240 px and show at least 5/4 complete rows in Compact/Comfortable. Start data on figure pages within 320/380 px. At 1280 × 800 start within 240/280 px and show 12/10 rows when available. Use the density and target checks in both languages.

### 7d. This file replaces the older RULES.md

The older front-end-only `RULES.md` said "database and server stay as they are". That rule is gone. Where any older text, README or prompt says no migration, no new API, "UI only", "list it under Needs a server change" or "do not build", this file wins: build the server part in the same prompt.

### 8. Tests and checks (every prompt)

- Server tests in `tests/<module>-<part>.test.js` (Node test runner) for every new route: happy path, validation error (422), no permission (403), wrong project (403 or 404), and each business rule named in the prompt, including the approval cycle and send-back where the prompt has them.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run erp:route-check`, and when the prompt changed the database: `npm run migrate`, `npm run erp:migration-check`, `npm run erp:db-lint`, `npm run erp:permission-audit`. Then the prompt's Playwright spec on the `mobile`, `tablet` and `desktop` projects with `noOverflow`, `bigEnough` and `everySize` from `e2e/cls-page-helpers.js` (made by prompt 051C). When the prompt makes or changes a printed paper: `npm run erp:print-check` (see [PRINT_FORMATS](PRINT_FORMATS.md)). If a script does not exist in this codebase, say so in the report and run the nearest one.
- Screenshots of every changed screen at 360 × 740, 390 × 844 and 1280 × 800 in `audit-reports/fresh-ui/<prompt number>/`, also in the pull request description.

### 9. Report at the end of every prompt

1. Back end: migrations (file names), tables and columns added, routes added (method and path), permissions and flags added, rules enforced, events.
2. Screens: files changed, one line each.
3. Check outputs and test counts.
4. Anything you could not do, and why.
5. Screenshots at 360 and 1280 px.
6. The last line: **"Visual approval: pending with the owner"** (for a prompt with no screens: "Visual approval: not needed for this prompt (no screens)").

### 7f. The owner's standing rules (19 and 20 Dec 2026, every module)

1. Every module has its own separate dashboard (its own prompt and screen), showing budget with a comparison (budget, committed, actual, balance, variance).
2. Everything maps automatically into Accounts with no re-entry: each module emits the posting events of every money step.
3. Taxes (GST, TDS, labour cess and other Indian taxes) are options; no rate in code; marked "confirm with tax adviser"; GST can be optional per party.
4. Every extra suggestion goes under an on/off option.
5. Compact phone layout with the five-place bottom bar (section 7e); site screens work offline.
6. Everything goes through the approval protocol; no phone discussions; every step recorded.
7. Drawing references everywhere (RFI, QC, measurement sheets), pulled from the WBS item.
8. Reports in proper formats, Excel and PDF, on the shared report standard with the sign-off block.
9. Process: build a step, show previews, ask "anything to add?" with 2 or 3 suggestions.
10. Final approval alerts: each main approval, on its final act, posts an alert card to the concerned department, project and custom chat groups (prompt 330); the card opens the document, its approval history and every linked record (prompt 331's catalogue).

### 7g. Building on CLS_IPMs (repo check, 20 Dec 2026)

**CLS-1 · Building on CLS_IPMs (repo check of 20 Dec):** the owner builds in `sahaainfra/CLS_IPMs`, a fresh build in which prompts 001 to 051 and the catch-up 051A to 051J are done. Where this prompt says a module, table, file, flag, permission or route "already exists" or is "the owner's own", look in CLS_IPMs first: if it is there, extend it; if not, build it new with the behaviour and tables this prompt describes, in this repo's layout (module `index.js` registered in `src/server/modules/registry.js`, with `routes.js`, `home.js`, `provision.js`; one flag per module part in `docs/erp/FLAGS.md`; permission keys added to `docs/erp/PERMISSION_BASELINE.json`, using the placeholder keys already there). Flag and permission names in this prompt are the names to use unless CLS_IPMs already has a key for the same thing (then use that one and say so in the report). Use the workdesk kit, `buildHome` and `ui_work_items`, `/agentic` and the helpers `noOverflow`, `bigEnough`, `everySize` from prompt 051C; events, the posting queue, idempotency and the final-approval hook from prompt 051D; Excel and PDF through the print kit and, from prompt 439, the server run engine.

Read `docs/erp/NAMES_MAP.md` (prompt 051A) for the real names.

### 7h. Tenders and rate schedules (owner, 20 Dec 2026)

Schedules of rates (CPWD DSR, state SOR or SSR, MoRTH, MES, client) are kept as published, book by book, edition by edition and year by year, for civil, electrical, horticulture and roads and highways, and never changed after release. Our own working rates are kept apart, at central, state and city level. Overheads, contractor's profit and every add-on percentage come from a released overhead and profit profile, never from code (Step 10, prompts 485 to 505; Step 9's rate pages build the tables in that shape from the start).

## How to work (for GPT-6.3 Astra and Claude Opus 5.6)

- **Plan, then work to the end.** Say in a few lines what you will do, then do it. Give a short update when you start a new major part or change the plan.
- **Done means:** everything this prompt asks is built, every check it lists passes, and the Report is written. Build, run, fix and run again without stopping for a review. The owner looks at the screens at the end; do not wait for that.
- **Read what you need:** this prompt, `AGENTS.md`, `docs/erp/NAMES_MAP.md` and the code you will touch. Open a section of `docs/erp/CLS_FULLSTACK_RULES.md` when this prompt is not clear on a point.
- **If unsure:** take the safer option and write it in the report. Do not invent a business rule, rate, date or figure. If one part is blocked, finish the rest and say what is missing and why. Do not swap in a different result.
- **Ask first only** before something that cannot be undone or reaches outside this work: deleting or rewriting stored data or files you did not create, force-pushing, deploying, spending money or signing up to a service.
- **Scope:** build what this prompt asks, with no extra features, libraries or refactoring. Never weaken, skip or delete a test to make it pass.
- **Long run:** commit after each part with its tests passing. On starting, or after a break, look at what is already in the repository and continue from the first missing part.

## Standing checks

1. **Who can see it.** A list, report, event, notification, download or search returns a row only if the viewer may open that very record (the module's own `canView` or scope function). A module-wide or project-wide permission is not enough. Amounts and personal details need the permission of the module that owns them. Salaries are seen only by management, HR, the Accounts Manager and the project manager (own project); everyone still sees their own payslip (FX-A).
2. **Role test for every new read route:** one allowed role, one role in the same project that must not see it, one user of another project.
3. **Lists page in the database** (`LIMIT`/`OFFSET` or a cursor, default 50, at most 100). Never load all rows and slice in JavaScript. No query inside a loop over rows where one joined query does it.
4. **The server thread stays free:** file copying, encryption, image conversion, PDF or Excel building over 200 ms runs in a worker thread.
5. **"Today" is the India date** (`Asia/Kolkata`), from one shared helper, on server and client.
6. **Every unexpected error is logged** with the request id, without passwords, codes, tokens or personal details.
7. **No secrets or real personal data** in code, seeds, documents or screenshots.
8. **Before finishing:** `npm run migrate` on an empty database, `npm run test:unit`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run erp:permission-audit`, `npm run erp:db-lint` all pass, or the report names what did not and why.

New words: first look in `terms.json`. A new word is added there in three languages with its meaning. A prompt that gives a different Telugu label is followed for its meaning; the wording comes from the list. `npm run erp:words-check` is part of every prompt's checks.
