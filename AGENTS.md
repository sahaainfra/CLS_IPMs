# CLS Infra ERP interface

Preserve the owner's compact layout across future prompts unless the owner explicitly requests a change.

- Keep the product name **CLS Infra ERP** as plain text in the shared ProductName component. Keep branding separate from navigation controls. Do not add a logo, icon or tagline to the name.
- Keep phone navigation in five equal slots in this order — Home, My Work, Chat, My Day, More. Keep Chat centered with a larger 26px icon on a light blue background. Keep the same bar on every phone workspace page, including Chat. My Day opens personal attendance. More opens the menu. Keep Search and the permitted camera shortcut in the toolbar.
- Preserve the phone, tablet and desktop layouts. Use the spacing variables from src/client/platform/layout.css for new pages and shared panels. Keep controls readable, touch targets accessible and safe-area clearance intact.
- Check the layouts at 360, 390, 768 and 1280 px including enlarged text. Run the compact layout and shell visual tests for interface changes.
- Follow [CLS full-stack rules](docs/erp/CLS_FULLSTACK_RULES.md) and the [repository names map](docs/erp/NAMES_MAP.md).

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
