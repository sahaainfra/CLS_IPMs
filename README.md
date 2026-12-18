# CLS Infra ERP · development foundation

Use Node 24+ and run `npm ci`, then `npm run dev`. The API starts on port 3000 and Vite on 5173. Check `/api/v1/health` through either server. Express checks sign-in and project assignments against SQLite. The existing workspace still uses browser samples. Use fictional data only.

To enable the local seeded demo, copy `.env.example` to `.env`, set a local DEMO_PASSWORD and set ERP_DEMO_SEED=true before starting with a fresh development database. Sign in with `ramesh.p` and that password. The server stores salted hashes. For a different demo password, choose a new local DATABASE_PATH. See [server status and startup](docs/erp/CLS_FULLSTACK_STATUS.md) for the migration and seed commands.

## Sign in

Enter the user ID or the seeded mobile number and password, or choose SMS or email. For development demos, find the latest message for the selected address in the private local directory `data/mail/`. No external messages are sent in demo mode. Never publish this directory or the local encryption key. Delete expired messages when finished.

Use the PIN checkbox during sign-in to trust a device. To enrol an authenticator or change your password, open Account on desktop or Menu → Settings and text size on mobile. Save the ten recovery codes when they are displayed. Password changes end all sessions and remove device trust. Sign out ends the current session.

The root app requires a server session. The standalone frame at `/src/client/platform/shell/` is a development fixture with sample data and a demo role selector. The business modules still display local examples. See [IAM operations](docs/erp/IAM.md) for delivery settings and the demo directory.

Run `npm run erp:tokens` after editing design-tokens.json. Use `npm run lint`, `npm run typecheck`, `npm run build` and `npm test`. Playwright uses system Chromium when available, otherwise run `npx playwright install chromium` first. Run `CAPTURE=1 npm test` to refresh the review images.
