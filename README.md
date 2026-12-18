# CLS Infra ERP login demo

Use Node 22.12+ and run `npm ci`, then `npm run dev`. The eight screens run entirely in the browser. Use sample data only. There is no ERP connection, account access, message delivery or password storage.

- Enter any nonempty sample ID and password. Enter the code shown on the next screen, initially **482719**. Changing channels or resending creates a new sample code. The remember checkbox carries between steps for this demo only.
- Use **1234** on the phone PIN screen. Two incomplete credential submissions display a simulated CAPTCHA.
- After verification, choose authenticator setup or change password. The QR, setup key and backup codes are public examples. Use the displayed sample code for enrollment.
- Forgot password opens a simulated reset link. Use `/?expired` to view a session expiry notice. Screens can also be opened directly with #credentials, #mfa, #pin, #enrol, #backup, #forgot, #reset and #password.

Run `npm run erp:tokens` after editing design-tokens.json. Use `npm run lint`, `npm run typecheck`, `npm run build` and `npm test`. Playwright uses system Chromium when available, otherwise run `npx playwright install chromium` first. Run `CAPTURE=1 npm test` to refresh the review images.
