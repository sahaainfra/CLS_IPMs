# 036 · Staff and HR · Recruitment pages 7–12

## Database and services

| Object | Change |
|---|---|
| `migrations/20261219170000_hr_recruitment.up.sql` | Adds candidate and offer records with foreign keys, version, audit and retry fields. |
| `migrations/20261219170000_hr_recruitment.down.sql` | Removes offers before candidates on rollback. Export both first. |
| `migrations/20261219170100_hr_recruitment_indexes.up.sql` | Adds project-first indexes on both tables after the initial database lint check. |
| `migrations/20261219170100_hr_recruitment_indexes.down.sql` | Removes the two project indexes only. |
| `hr_candidates` | Stores name, designation, optional hiring request, stage and experience in thousandths of a year. |
| `hr_offers` | Stores a candidate's annual pay in integer paise and joining date. A composite foreign key keeps the offer in the candidate's company and project. |
| `hr_work` | The register now counts linked candidates for hiring requests. No change to the table. |
| `wf_instances` and `wf_tasks` | HR_OFFER uses the existing HR_WORK manager and HR review chain. The workflow service records decisions, history and notifications. |

### Endpoints by page

| Method and path | Purpose |
|---|---|
| `GET /api/v1/hr/requisitions` | Pages 7 and 8 use the existing project, owner and request choices. |
| `GET /api/v1/hr/requisitions/:id` | Page 7 reads the linked candidate count, priority and approval reference. |
| `POST /api/v1/hr/requisitions` | Page 8 saves a numbered draft using the existing service. |
| `PUT /api/v1/hr/requisitions/:id` | Page 7 edits a versioned draft. |
| `POST /api/v1/hr/requisitions/:id/submit` | Page 7 submits the draft for review. |
| `GET /api/v1/hr/candidates` | Pages 9 and 10 get scoped candidate results, stages and requisition choices. |
| `GET /api/v1/hr/candidates/:id` | Page 10 opens the selected candidate and any linked offer. Direct navigation uses first. |
| `POST /api/v1/hr/candidates` | Page 10 creates a candidate and validates the optional requisition against the project. |
| `PUT /api/v1/hr/candidates/:id` | Page 10 updates candidate details and recruitment stage. |
| `GET /api/v1/hr/offers` | Pages 11 and 12 load scoped offers and candidates eligible for an offer. |
| `GET /api/v1/hr/offers/:id` | Page 12 loads pay, joining date, candidate, current status and approval reference. |
| `POST /api/v1/hr/offers` | Page 12 creates one offer per candidate. |
| `PUT /api/v1/hr/offers/:id` | Page 12 updates the pay and joining date on a draft. |
| `POST /api/v1/hr/offers/:id/submit` | Page 12 sends the saved pay and project to the shared approval service. |
| `GET /api/v1/workflow/protocol` | The existing approval component loads the record's review history and available actions. |
| `POST /api/v1/workflow/tasks/:id/act` | Authorised reviewers record a decision through the existing workflow. |
| `POST /api/v1/workflow/instances/:id/resubmit` | The shared protocol handles resubmission when available. |
| `POST /api/v1/workflow/instances/:id/withdraw` | The shared protocol handles permitted withdrawals. |

The six existing navigation entries use ff.hr.p0701 and hr.employee.view. Requisition writes retain hr.employee.create. The new hr.recruitment.manage permission grants HR managers and payroll officers candidate and offer writes within their assigned projects. This role choice follows the demo's HR and payroll responsibilities. The approval service excludes the submitter. Swathi G can submit to Ramesh P or the bridge manager and then Suresh K. A submission by Suresh K requires a different eligible HR reviewer. No extra reviewer was added to the demo.

Every new write validates input, permission, project and flag. Creation keys are scoped by company and creator. Duplicate submissions use the protocol's replay handling. Edits check versions. Once submitted, the offer and linked candidate are locked. The service writes changes and audit events in the same transaction.

## Server verification

All five HR route tests passed. Each of the nine new routes has a successful request, a denied site-engineer request (403), an invalid project (422) and an inaccessible project (403). Tests also cover mismatched candidates and requests, invalid pay and dates, retry conflicts, stale versions, duplicate offers, review locks, final manager and HR decisions and the audit chain. The existing requisition tests cover all five requisition calls.

Lakeview has Rohit N and Aruna S against the Site engineer request. NH-44 has Uma A and Kavya R in the general pipeline, leaving the urgent Surveyor request unfilled. Rohit's offer is a draft. Uma's offer is submitted to the manager. The candidate list and offer builder use records returned by the server.

## Phone review

The six original pages fit at 360 px and the measured controls met 44 px. The main issues were duplicate information, demo-only content and crowded first views.

| Page | Pattern | Review and change |
|---|---|---|
| 7 · Requisition | Record | A single request repeated its title in a picker. The picker appears only with multiple choices. The pipeline link now carries the request reference. |
| 8 · New Requisition | Form | The priority and save controls fell below the phone bar. Positions and priority now share a row. |
| 9 · Candidate Pipeline | List | The demo notice, picker and filter stack hid most applicants. Compact rows show the project, role and stage. |
| 10 · Candidate | Record | A synthetic reference and generic approval steps obscured the candidate. Real experience, stage and linked actions replace them. |
| 11 · Offers | List | The register repeated the selected sample below the list. Each offer now shows its own pay, date and written state. |
| 12 · Offer Builder | Form | Free-text names could diverge from candidate records. The form selects a project candidate and derives the designation. |

## Changed files

The migration files are listed above. The implementation also changes these files.

| File | Change |
|---|---|
| `src/server/modules/hr/index.js` | Registers the tables and scoped offer workflow resolver. |
| `src/server/modules/hr/routes.js` | Routes the nine new handlers and declares their permissions. |
| `src/server/modules/hr/recruitment.js` | Implements candidate and offer queries, validation, transactions, locks, audit and submission. |
| `src/server/modules/hr/register.js` | Counts actual candidates per requisition. |
| `src/server/modules/hr/staff.js` | Shares existing scope, access and pagination helpers. |
| `src/server/modules/hr/validators.js` | Shares strict calendar date validation. |
| `seeds/demo/hr.js` | Defines the two project fixtures. |
| `seeds/demo/two-projects.js` | Creates applicants, offers and one review through the services with stable keys. |
| `docs/erp/PERMISSION_BASELINE.json` | Registers recruitment management access. |
| `docs/erp/DB_CHANGES.md` | Records both migrations and rollback effects. |
| `docs/erp/CLS_FULLSTACK_STATUS.md` | Updates registered counts and links this review. |
| `src/client/modules/hr/HrPage.jsx` | Uses signed-in data for pages 7–12 and resets forms when changing pages. |
| `src/client/modules/hr/StaffPages.jsx` | Loads scoped records, choices, searches and page changes through the shared request hook. |
| `src/client/modules/hr/Requisitions.jsx` | Compacts the form and links the record to the pipeline. |
| `src/client/modules/hr/Recruitment.jsx` | Uses shared work rows, status labels and approval controls for candidate and offer flows. |
| `src/client/modules/hr/catalog.js` | Removes replaced hard-coded examples and the local offer form. |
| `src/client/modules/hr/home/labels.js` | Adds Telugu hiring labels and states. |
| `src/client/modules/hr/hr.css` | Wraps register content and sizes compact form columns. |
| `tests/foundation-start.test.js` | Updates expected migration and audit counts. |
| `tests/hr-routes.test.js` | Exercises all new routes and two independent approval steps. |
| `e2e/hr-pages.spec.js` | Adds signed-in everySize checks, filtering and a candidate-to-offer submission with reload. |

## Check results

- Both migrations applied. All 59 migration tests passed. Database lint checked 76 tables. The integrity check verified 33 migration checksums, foreign keys and one company audit chain.
- A fresh demo seed wrote 5,131 rows including audit entries. The second run wrote zero.
- Permission audit passed with 30 roles and 64 permissions. Lint, typecheck, production build, bundle budget, full-stack smoke and the audit-chain walk passed.
- The six Telugu pages passed overflow, touch and XL checks at 360 px. Shared project names and breadcrumbs remain in English. The design ZIP was unavailable, so the review used the supplied requirements and existing workdesk kit.
- `npm test` passed 111 unit tests and 165 browser tests, including compact layout and shell visual review.
- `npm run erp:route-check` passed all 84 checks. `npx playwright test e2e/hr-pages.spec.js` passed all 21 cases. Signed-in pages at all four widths passed normal and XL layout checks with no horizontal overflow, clipped controls, targets under 44 px or console errors. The workflow test saved and edited a candidate and offer, submitted the offer and verified its state after reload.
- Verified all 30 screenshot links and image dimensions. `git diff --check` passed.

## Screenshots

| Screen | 360 × 740 | 390 × 844 | 768 × 1024 | 1280 × 800 | Telugu 360 |
|---|---|---|---|---|---|
| Requisition | [360](fresh-ui/036/requisition-360.png) | [390](fresh-ui/036/requisition-390.png) | [768](fresh-ui/036/requisition-768.png) | [1280](fresh-ui/036/requisition-1280.png) | [Telugu](fresh-ui/036/telugu-requisition-360.png) |
| New Requisition | [360](fresh-ui/036/new-requisition-360.png) | [390](fresh-ui/036/new-requisition-390.png) | [768](fresh-ui/036/new-requisition-768.png) | [1280](fresh-ui/036/new-requisition-1280.png) | [Telugu](fresh-ui/036/telugu-new-requisition-360.png) |
| Candidate Pipeline | [360](fresh-ui/036/pipeline-360.png) | [390](fresh-ui/036/pipeline-390.png) | [768](fresh-ui/036/pipeline-768.png) | [1280](fresh-ui/036/pipeline-1280.png) | [Telugu](fresh-ui/036/telugu-pipeline-360.png) |
| Candidate | [360](fresh-ui/036/candidate-360.png) | [390](fresh-ui/036/candidate-390.png) | [768](fresh-ui/036/candidate-768.png) | [1280](fresh-ui/036/candidate-1280.png) | [Telugu](fresh-ui/036/telugu-candidate-360.png) |
| Offers | [360](fresh-ui/036/offers-360.png) | [390](fresh-ui/036/offers-390.png) | [768](fresh-ui/036/offers-768.png) | [1280](fresh-ui/036/offers-1280.png) | [Telugu](fresh-ui/036/telugu-offers-360.png) |
| Offer Builder | [360](fresh-ui/036/offer-builder-360.png) | [390](fresh-ui/036/offer-builder-390.png) | [768](fresh-ui/036/offer-builder-768.png) | [1280](fresh-ui/036/offer-builder-1280.png) | [Telugu](fresh-ui/036/telugu-offer-builder-360.png) |

Visual approval: approved by the owner
