# CLS Infra ERP frontend demo

Use Node 22.12+ and run `npm ci`, then `npm run dev`. The login and workspace run entirely in the browser. Use sample data only. There is no ERP connection, account access, message delivery or password storage.

- Enter any nonempty sample ID and password. Enter the code shown on the next screen, initially **482719**. Changing channels or resending creates a new sample code. The remember checkbox carries between steps for this demo only.
- Use **1234** on the phone PIN screen. Two incomplete credential submissions display a simulated CAPTCHA.
- After verification, Home opens. On desktop, select the profile at the bottom of the sidebar. On a phone or tablet, choose Menu → Settings and text size. From there, switch demo roles, set up an authenticator, change a password or sign out. The QR, setup key and backup codes are public examples. Use the displayed sample code for enrollment.
- Forgot password opens a simulated reset link. Use `/?expired` to view a session expiry notice. Screens can also be opened directly with #credentials, #mfa, #pin, #enrol, #backup, #forgot, #reset and #password.

The workspace uses sample projects and English labels. Login supports English, Telugu and Hindi. Refreshing the workspace keeps the demo open in that tab. Sign-out closes the session. Project activity, chat and photo data remain in browser storage for each demo role. No data is sent to an ERP server.

Use Ctrl K to find a module or record. Try PO-1187 as the sample record code. The standalone frame preview is available at `/src/client/platform/shell/` during development.

Run `npm run erp:tokens` after editing design-tokens.json. Use `npm run lint`, `npm run typecheck`, `npm run build` and `npm test`. Playwright uses system Chromium when available, otherwise run `npx playwright install chromium` first. Run `CAPTURE=1 npm test` to refresh the review images.
