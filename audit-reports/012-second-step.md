# 012 · Enforce two-step access and device PIN limits

## Server

Migration `20261218210000_iam_factors` adds `iam_factor_policy` for company-wide two-step sign-in. Director, CFO and Accounts Manager always require two factors. The new POST paths share the existing IAM services.

- `/api/v1/auth/otp/send` issues a six-digit code with a 30-second resend delay and five-minute expiry. Development logs codes locally.
- `/api/v1/auth/otp/verify` accepts three guesses per delivered code, requires the other factor where applicable and prevents replay.
- `/api/v1/auth/pin/set` stores a salted hash of four to six digits for one browser.
- `/api/v1/auth/pin/verify` removes the PIN after five failed guesses. Password sign-in remains available.
- `/api/v1/auth/totp/setup` binds the encrypted setup key to the session.
- `/api/v1/auth/totp/confirm` verifies the authenticator and prevents reuse of a time step.
- `/api/v1/auth/backup-codes` grants one view of ten single-use recovery codes.

All four new second-step tests passed, including attempts to bypass role policy. The foundation API walk also passed through the finance approval and verified the audit chain.

## Screens

Account security now lets a person set a PIN. The PIN screen shows the registered name and 64 px keypad. Verification uses one autofill field behind six digits and preserves a leading zero on paste. Authenticator setup uses numbered instructions. Backup codes require acknowledgement before continuing.

Compared with L2, the available channels are SMS and email. The configured service has no WhatsApp channel. Only password-verified destinations show part of the registered contact. The timer starts at 30 seconds. Authenticator and backup choices depend on enrolment. Captures of enrolment and backup use disposable test identities from an isolated in-memory database. The demo never contacts a live provider.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The full test run passed 82 unit and integration tests and 111 browser tests. The focused run passed 27 browser tests.
- Phone checks use resized Chromium windows. Hardware keyboards, SMS autofill and native screen reader speech need device testing.

## Screenshots

- [backup-1280](fresh-ui/step-01-login/backup-1280.png)
- [backup-360](fresh-ui/step-01-login/backup-360.png)
- [backup-390](fresh-ui/step-01-login/backup-390.png)
- [backup-768](fresh-ui/step-01-login/backup-768.png)
- [enrol-1280](fresh-ui/step-01-login/enrol-1280.png)
- [enrol-360](fresh-ui/step-01-login/enrol-360.png)
- [enrol-390](fresh-ui/step-01-login/enrol-390.png)
- [enrol-768](fresh-ui/step-01-login/enrol-768.png)
- [mfa-1280](fresh-ui/step-01-login/mfa-1280.png)
- [mfa-360](fresh-ui/step-01-login/mfa-360.png)
- [mfa-390](fresh-ui/step-01-login/mfa-390.png)
- [mfa-768](fresh-ui/step-01-login/mfa-768.png)
- [pin-1280](fresh-ui/step-01-login/pin-1280.png)
- [pin-360](fresh-ui/step-01-login/pin-360.png)
- [pin-390](fresh-ui/step-01-login/pin-390.png)
- [pin-768](fresh-ui/step-01-login/pin-768.png)

Visual approval: approved by the owner for the queued tasks
