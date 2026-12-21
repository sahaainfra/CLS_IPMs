# 086 · Machinery icons

## Server

- `20261221100000_machine_types` adds a checked field on mdm_items and an index scoped by company and project. The existing plant_machine_units.class_item_id supplies the link.
- `GET /api/v1/plant/register`, `/plant/home`, `/plant/list` and `/plant/record` carry typed fleet details into the dashboard, work items and details.
- `GET /api/v1/plant/equipment` and `/plant/equipment/:id` return class information for Machine Master, scans and Equipment 360. Operational reads use the same source.
- The seed uses eight Item Master rows and links all 38 machines. The integration test checks for missing class links. The unit test checks all types, explicit type precedence, four legacy name cases and the generic fallback.

## Interface

The repository had no construction glyph set. I added the nine supplied outlines and drew the remaining three on the same 24-unit grid. The icon registry drives the generated map. Each badge is decorative beside visible text. Only untyped legacy previews fall back to a prefix or words. Machine Master, equipment detail, operational forms, the register and home share the same component. The shell layout, bottom bar and branding are unchanged.

| View | Phone | Desktop |
| --- | --- | --- |
| Home | [360 px](fresh-ui/17-plant/home-360.png) | [1280 px](fresh-ui/17-plant/home-1280.png) |
| Equipment | [360 px](fresh-ui/17-plant/equipment-360.png) | [1280 px](fresh-ui/17-plant/equipment-1280.png) |
| Tc2 Details | [360 px](fresh-ui/17-plant/tc2-details-360.png) | [1280 px](fresh-ui/17-plant/tc2-details-1280.png) |
| Log Entry | [360 px](fresh-ui/17-plant/log-entry-360.png) | [1280 px](fresh-ui/17-plant/log-entry-1280.png) |
| Fuel Issue | [360 px](fresh-ui/17-plant/fuel-issue-360.png) | [1280 px](fresh-ui/17-plant/fuel-issue-1280.png) |
| Job Cards | [360 px](fresh-ui/17-plant/job-cards-360.png) | [1280 px](fresh-ui/17-plant/job-cards-1280.png) |

## Checks

- A fresh database applied 75 migrations. Two demo seeds wrote 57,333 and then zero changes including audit entries. Database integrity, foreign keys, migration checksums and the company audit chain passed. Database lint checked 182 tables. This repository has no erp:schema-diff command.
- Permission audit verified 497 registered method and path pairs, 34 roles and 115 permissions. Migration checks passed 59 of 59. The full API smoke walk passed.
- Token generation, lint, type checking, production build and bundle budget passed. The clean npm test rerun passed all 235 unit and integration tests. The project manager's Needs You expectation now counts two pending Lakeview pours.
- Playwright used isolated copies of the real seeded databases and a built client for the personal fixtures. The route checks also used the normal Vite servers. All 24 focused Machinery and icon checks passed, covering 360, 390, 768 and 1280 px, enlarged text, document width, touch targets and browser errors.
- The wider Playwright run covered 309 cases in two groups. Of 111 non-route tests, 109 passed initially. Two mobile shell tests started before the separate demo shell page had been built. Both passed after building it and on the final npm test rerun. Of 198 route tests, 197 passed initially. The tablet photo remained queued beyond the 15-second assertion. That test passed twice unchanged, with the same server and a fresh database. The cause of the delay remains unconfirmed.
- All seven phone groups passed again with screenshot capture enabled. The review includes 78 views at each of 360, 390 and 1280 px and one tablet Home capture.

Visual approval: pending with the owner
