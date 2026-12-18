# 013 · Secure password recovery and verify all eight login screens

## Server

Migration `20261218220000_iam_history` adds `iam_password_history`. It retains two previous salted password hashes per user. The current hash stays in `iam_users`. Changes before this migration cannot be reconstructed.

- POST `/api/v1/auth/forgot` responds identically for registered and unknown identifiers. A registered contact receives a one-use code in the reset link. Development logs the link locally.
- POST `/api/v1/auth/reset` accepts the code or a legacy token, rejects expired or reused links and checks the new password.
- POST `/api/v1/auth/password` verifies the current password before applying the same checks.
- GET `/api/v1/auth/me` returns password rules to the form. A stricter minimum is also returned with policy validation errors.

The server requires at least eight characters with a letter and a digit. It rejects the current and two preceding passwords. A reset revokes all sessions, PIN devices and challenges. The audit records recovery requests for registered users, successful changes and the number of sessions ended without including the code or password. All 17 authentication tests passed together against the real API, including two live sessions and a remembered browser.

## Eight-screen review

Forgot password uses a single acknowledgement. The reset and account forms show ticked rules as the person types. Only the server can check password history, so the form lists it separately and reports reuse beneath the new password. Account changes also ask for the current password. Signed-out and expired-session notices use the blue tint.

Compared with L1 and L3, the approved text-only branding replaces the logo and subtitle. Empty credential fields, conditional PIN availability, code delivery choices and the version line reflect actual app state. Compared with L2, SMS and email replace WhatsApp, the resend delay is 30 seconds, and backup codes appear only when the server offers them. The enrolment and backup images show disposable credentials from the isolated test database. No live SMS or email provider was used.


## Verification

- The migration check passed all 58 tests. Database checks, schema lint and the permission audit passed. The second demo seed wrote zero rows.
- Lint, type checking and production build passed.
- The full test run passed 83 unit and integration tests and 114 browser tests. The focused run passed 30 browser tests.
- Phone checks use resized Chromium windows. Hardware keyboards, SMS autofill and native screen reader speech need device testing.

## Screenshots

- [backup-1280](fresh-ui/step-01-login/backup-1280.png)
- [backup-360](fresh-ui/step-01-login/backup-360.png)
- [backup-390](fresh-ui/step-01-login/backup-390.png)
- [backup-768](fresh-ui/step-01-login/backup-768.png)
- [credentials-1280](fresh-ui/step-01-login/credentials-1280.png)
- [credentials-360](fresh-ui/step-01-login/credentials-360.png)
- [credentials-390](fresh-ui/step-01-login/credentials-390.png)
- [credentials-768](fresh-ui/step-01-login/credentials-768.png)
- [enrol-1280](fresh-ui/step-01-login/enrol-1280.png)
- [enrol-360](fresh-ui/step-01-login/enrol-360.png)
- [enrol-390](fresh-ui/step-01-login/enrol-390.png)
- [enrol-768](fresh-ui/step-01-login/enrol-768.png)
- [forgot-1280](fresh-ui/step-01-login/forgot-1280.png)
- [forgot-360](fresh-ui/step-01-login/forgot-360.png)
- [forgot-390](fresh-ui/step-01-login/forgot-390.png)
- [forgot-768](fresh-ui/step-01-login/forgot-768.png)
- [mfa-1280](fresh-ui/step-01-login/mfa-1280.png)
- [mfa-360](fresh-ui/step-01-login/mfa-360.png)
- [mfa-390](fresh-ui/step-01-login/mfa-390.png)
- [mfa-768](fresh-ui/step-01-login/mfa-768.png)
- [password-1280](fresh-ui/step-01-login/password-1280.png)
- [password-360](fresh-ui/step-01-login/password-360.png)
- [password-390](fresh-ui/step-01-login/password-390.png)
- [password-768](fresh-ui/step-01-login/password-768.png)
- [pin-1280](fresh-ui/step-01-login/pin-1280.png)
- [pin-360](fresh-ui/step-01-login/pin-360.png)
- [pin-390](fresh-ui/step-01-login/pin-390.png)
- [pin-768](fresh-ui/step-01-login/pin-768.png)
- [reset-1280](fresh-ui/step-01-login/reset-1280.png)
- [reset-360](fresh-ui/step-01-login/reset-360.png)
- [reset-390](fresh-ui/step-01-login/reset-390.png)
- [reset-768](fresh-ui/step-01-login/reset-768.png)

Visual approval: approved by the owner for the queued tasks
