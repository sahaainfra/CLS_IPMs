# 051A · Standing rules and repository names

The lookup tables cover server and client modules, 13 feature gates, all 76 previous permissions and four new keys, 18 menu placeholders, shared services, naming differences and validation commands. The map uses the seeded navigation table and the permission baseline. No new route, table or user interface belongs to 051A.

The package has no erp:db-baseline, migration:new or erp:schema-diff script. They were omitted as requested.

## Files

- `AGENTS.md` — Points future changes to the standing rules.

- `docs/erp/CLS_FULLSTACK_RULES.md` — Installs the supplied text, including sections 7e through 7h.

- `docs/erp/NAMES_MAP.md` — Maps later prompts to the working implementation and the new service interfaces.

- `docs/erp/FLAGS.md` — Includes the existing payroll register gate and both new UI gates.

- `docs/erp/CLS_FULLSTACK_STATUS.md` — Updates totals and links to this release.

- `tests/names-map.test.js` — Compares documented flags with the seed, checks role grants and verifies the four rule sections.

## Verification

- Migration, rollback and repeatability checks passed. The database verified 47 migration checksums, 108 tables, foreign keys and the company audit chain. The second demo seed wrote zero rows.
- The permission audit passed with 30 roles and 80 permissions. All 59 foundation tests passed.
- Lint, type checking, production build, bundle budget and the full-stack API smoke walk passed.
- The first shared test run reached the login rate limit. Isolated personal test databases resolved the conflict without changing application limits. The final npm test run passed all 144 unit tests and all 237 browser tests, including app-frame and agentic, with no skips.
- All 126 route checks passed. The new pages were tested at 360, 390, 768 and 1280 pixels, including enlarged text and 44-pixel touch targets. Offline day close synchronized once on each browser profile.

Visual approval: not needed for this prompt (no screens)
