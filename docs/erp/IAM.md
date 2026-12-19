# CLS sign-in and access

The root app uses the session cookie for every signed-in request. The API resolves the active user and assignments from SQLite on each request. Server services must check `can(actor, permission, { projectId })` with the project from the target record. The flat permissions list is for navigation. A null assignment project represents a company grant. Use the company ID from the actor when looking up records.

## API contract

Use the prefix `/api/v1/iam`. The sign-in form uses equivalent paths under `/api/v1/auth` for all authentication calls, including recovery. Send JSON and an independent random `Idempotency-Key` for each write. The client does this automatically. Reusing a successful write key within 24 hours returns 409 without replaying private data. Unkeyed clients still have the one-use rules for challenges and recovery. Success responses contain `data`. Invalid input returns 422, missing sessions 401, denied access or invalid credentials 403, lockouts 423 and throttled sign-in or code requests 429.

| Existing screen | Method and relative path | Input and result | Access |
| --- | --- | --- | --- |
| Sign in | POST /auth/login | user ID or mobile in user, password. Returns identity or an authenticator challenge | Public |
| Sign in by code | POST /auth/otp/send | user, channel set to sms or email. Returns challenge | Public |
| Code or backup code | POST /auth/otp/verify | challenge, code. OTP may lead to an authenticator challenge | Public |
| Set PIN | POST /auth/pin/set | pin of 4 to 6 digits, sets device and trusted session cookies | iam.factor.manage |
| Enter PIN | POST /auth/pin/verify | pin with matching device cookie | Public |
| Set up authenticator | POST /auth/totp/setup | Returns Base32 secret and otpauth URI for QR rendering | iam.factor.manage |
| Confirm authenticator | POST /auth/totp/confirm | code from the app | iam.factor.manage |
| Save backup codes | POST /auth/backup-codes | Ten single-use codes, displayed once | iam.factor.manage |
| Forgot password | POST /auth/forgot | user. Same acknowledgement for known and unknown users | Public |
| Reset password | POST /auth/reset | code (or legacy token) and password | Public |
| Choose a new password | POST /auth/password | current and password | iam.password.change |
| Home and session restore | GET /me | Returns login, userId, companyId, name, designation, language, roles and permissions | iam.session.view |
| Account | POST /auth/logout | Ends only the current server session | iam.session.end |

## Security and delivery

- Director, CFO and Accounts Manager always need two factors. Setting `iam_factor_policy.require_mfa` to 1 applies the same rule across a company. Enrolled users verify an authenticator or backup code. Others verify the password and an OTP to a registered contact. The client submits the preceding challenge when switching channels or resending.

- Passwords, device PINs and OTPs use salted scrypt. Session IDs, device IDs, reset tokens and random recovery codes are stored as digests. Authenticator secrets use AES-256-GCM. Keep the development key in `data/.auth-key` private and back it up with the database. Staging and production require a stable 64-hex-character AUTH_KEY and enforce Secure cookies. The foundation gates keep IAM off in those environments.
- Sessions last 12 hours or 30 days with remember enabled or after PIN setup or verification. Cookies use HttpOnly and SameSite=Lax. Enrolling an authenticator revokes old trusted devices and other sessions. Setup expires in 10 minutes. Confirmation opens a five-minute window to request the recovery codes from the same session. Authenticator time steps cannot be reused.
- After three failures, send the encrypted captcha proof and answer along with the password. Five failed attempts lock the account for 15 minutes. Five wrong PINs remove the device PIN. Each OTP has three tries and a 30-second resend interval. Expired locks are cleared and audited on the next credential attempt. The security audit records requests, failures, locks, unlocks, factors, recovery, session issuance and logout without recording credentials. Each 15-minute window allows 20 login requests per account and 100 per IP. Code send and forgot each allow six per account and 50 per IP. Throttled forgot requests receive the generic response.
- A new OTP replaces the previous one. It lasts five minutes. Reset links expire in 30 minutes and can be used once. The default company policy requires at least eight characters, a letter and a digit. The current and two previous passwords cannot be reused. Password changes revoke all sessions, devices and outstanding challenges.
- Development logs codes and creates private JSON files under `data/mail/`. Use the code or open the resetLink in the latest file for the recipient. The default APP_ORIGIN is http://127.0.0.1:5173. Set it to the browser origin when using a different host. Keep local mail private and remove expired files. A non-demo deployment needs an HTTPS AUTH_RELAY_URL and bearer AUTH_RELAY_TOKEN. The relay receives JSON with to, channel, expiresAt and code and, for reset messages, resetLink. The server dispatches after commit and reports delivery failures without logging secrets. No provider credentials ship with the app.
- `npm test` starts a separate in-memory API and frontend on loopback ports 3199 and 5199. It uses the sample environment file and leaves development accounts unchanged.

## Demo directory

Set ERP_DEMO_SEED=true and DEMO_PASSWORD in the private environment before the first seed. Each mobile number is synthetic. Addresses use the reserved example.invalid domain. See [role designations](06_ROLE_CATALOGUE.md) and [permission grants](PERMISSION_BASELINE.json).

| Name | Login | Mobile | Role | Scope |
| --- | --- | --- | --- | --- |
| Ravi S | ravi.s | 0000000001 | DIR | LVR-A, NH44-B |
| Mahesh R | mahesh.r | 0000000002 | PD | LVR-A, NH44-B |
| Ramesh P | ramesh.p | 0000000003 | PM | LVR-A |
| Venkat S | venkat.s | 0000000004 | PM | NH44-B |
| Sravani T | sravani.t | 0000000005 | PCMGR | LVR-A, NH44-B |
| Kavitha N | kavitha.n | 0000000006 | PCE | LVR-A, NH44-B |
| Lakshmi V | lakshmi.v | 0000000007 | ACCMGR | company |
| Suresh B | suresh.b | 0000000008 | CFO | company |
| Naveen K | naveen.k | 0000000009 | ACC | company, NH44-B |
| Anil M | anil.m | 0000000010 | COMMGR | LVR-A, NH44-B |
| Lakshmi K | lakshmi.k | 0000000011 | EST | LVR-A, NH44-B |
| Suresh V | suresh.v | 0000000012 | EST | LVR-A, NH44-B |
| Vamsi D | vamsi.d | 0000000013 | EST | LVR-A, NH44-B |
| Naveen R | naveen.r | 0000000014 | EST | LVR-A, NH44-B |
| Anitha R | anitha.r | 0000000015 | PLAN | LVR-A |
| Prasad N | prasad.n | 0000000016 | PLAN | NH44-B |
| Kiran J | kiran.j | 0000000017 | SE | LVR-A |
| Gopal K | gopal.k | 0000000018 | SE | NH44-B |
| Harish M | harish.m | 0000000019 | SE | LVR-A |
| Suresh K | suresh.k | 0000000020 | HRMGR | company |
| Swathi G | swathi.g | 0000000021 | PAY | company |
| Ganesh P | ganesh.p | 0000000022 | PMSUP | LVR-A |
| Srinu M | srinu.m | 0000000023 | PMSUP | NH44-B |
| Padma L | padma.l | 0000000024 | MDSTEW | company |
| Gopal R | gopal.r | 0000000025 | MDSTEW | company |
| Sridhar V | sridhar.v | 0000000026 | SYSADM | company |
| Admin CLS | admin.cls | 0000000027 | ITADM | company |

## Project access register

`GET /api/v1/iam/access?projectId=LVR-A` reads a single project under `ff.iam.p0203`. The service requires a session and `iam.user.view` for that project. It returns `data` with projectId, asOf, users, unused, twoStepPercent, accessRequests and rows. Missing or invalid project codes return 422 for permitted readers. Unknown projects return 404. Users outside the permission scope receive 403.

Account observations record the date of the security review, the last sign-in date and two-step status. Accounts without a linked identity cannot authenticate. Membership in this register grants no role. The 60-day cutoff is inclusive. The request total includes grants and reviews and excludes removals. All three types appear in the work list.

The seed uses the SYSADM `iam.access.create` permission and the IAM number series. The initial requested stage precedes submission. The IAM_ACCESS workflow then requires the project manager and the IT administrator. The existing protocol stores returns, resubmissions and decisions. A decision on a demonstration record never changes a login or grants a real financial entitlement.

## Dashboard and directory

The following routes use the `/api/v1/iam` prefix, the existing `ff.iam.p0203` gate and the caller’s company. Supply a permitted project code as `projectId` or use `all` for the caller's available scope.

| Route | Permission | Data |
| --- | --- | --- |
| GET /home | iam.user.view | Project dashboard. Access requests require iam.assignment.view. Use view=users for account observations. |
| GET /account | iam.session.view | Choose welcome, profile, security or sessions with the view parameter. Personal data always belongs to the caller. |
| POST /profile | iam.session.view | Send name, phone, email, version and an Idempotency-Key header. Read the initial version from GET /account?view=profile. Stale versions and duplicate keys return 409. |
| GET /roles | iam.role.view | Role membership counts by project, including company-level assignments. |
| GET /assignments and /effective-access | iam.assignment.view | Active assignments and permission keys granted by those roles. Feature availability still depends on flags. |
| GET /policy and /login-history | iam.security.view | Company policy and events for users in scope. An observation records a last sign-in date only. A security audit event includes a timestamp. |
| GET /organisation, /projects, /org-chart and /cost-centres | org.view | Project sites, designation catalogue, reporting lead and centre descriptions. |

Display preferences are separate from verified mobile and email channels. A profile save records changed field names and versions in the audit log. Security reads exclude authenticator seeds, backup codes, session IDs and password material.
