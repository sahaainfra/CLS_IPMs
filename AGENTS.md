# CLS Infra ERP interface

Preserve the owner's compact layout across future prompts unless the owner explicitly requests a change.

- Keep the product name **CLS Infra ERP** as plain text in the shared ProductName component. Keep branding separate from navigation controls. Do not add a logo, icon or tagline to the name.
- Keep phone navigation in five equal slots in this order — Home, My Work, Chat, My Day, More. Keep Chat centered with a larger 26px icon on a light blue background. Keep the same bar on every phone workspace page, including Chat. My Day opens personal attendance. More opens the menu. Keep Search and the permitted camera shortcut in the toolbar.
- Preserve the phone, tablet and desktop layouts. Use the spacing variables from src/client/platform/layout.css for new pages and shared panels. Keep controls readable, touch targets accessible and safe-area clearance intact.
- Check the layouts at 360, 390, 768 and 1280 px in Compact and Comfortable. Run the compact layout and shell visual tests for interface changes.
- Follow [CLS full-stack rules](docs/erp/CLS_FULLSTACK_RULES.md) and the [repository names map](docs/erp/NAMES_MAP.md).

## Two layouts for every module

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

## Merging

- Run one prompt file at a time, in serial order.
- Work on a branch `erp/<file serial>`.
- Never commit half work to `main`.
- Merge into `main` only when every check of the prompt passes.
- Never force-push or rewrite history.
- A new migration id is later than the latest id in `main` (`npm run erp:migration-order`).
- Each finished prompt adds its own file `docs/erp/prompt-log/<serial>.md`.

## Standing checks

Follow [How to work](docs/erp/CLS_FULLSTACK_RULES.md#how-to-work-for-gpt-63-astra-and-claude-opus-56) and the [standing checks](docs/erp/CLS_FULLSTACK_RULES.md#standing-checks) for every prompt. Record which checks ran and their results in the prompt report.

Every prompt that adds a table adds its line to `ops/projectScope.js`. Later backup work (ERP-341, ERP-444) keeps the project packs and their schedules.

New words: first look in `terms.json`. A new word is added there in three languages with its meaning. A prompt that gives a different Telugu label is followed for its meaning; the wording comes from the list. `npm run erp:words-check` is part of every prompt's checks.
