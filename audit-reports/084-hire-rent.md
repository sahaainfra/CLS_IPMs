# 084 · Rent drafts from certified shifts

Open **Machinery → Rent draft** as Srinu M on the NH-44 Bridge Package. In December 2026, PR-2 has two certified days and one shift awaiting certification. The older 26-day planning record appears under Certified shifts as planned days. Only certified attendance contributes to rent. The November draft uses a separate approved agreement and a shift certified by Prasad N.

## How December is calculated

| Item | Result |
| --- | --- |
| 2 December | 6 working hours at the daily rate of ₹9,800 |
| 16 December | 6 working hours at the revised daily rate of ₹10,200 |
| 17 December | Awaiting certification, ₹0 |
| Attendance | 2 days, 12 working hours, 2 paid idle hours and 2 unpaid breakdown hours |
| Rent | ₹20,000 |
| Mobilisation and deductions | ₹1,000 added and ₹250 deducted |
| Taxable value | ₹20,750 |
| GST from the dated master | 18% or ₹3,735. Confirm with a tax adviser. |
| **Month total** | **₹24,485** |

The 18% is an example master value. GST is optional. The supplier provides the operator and the project supplies diesel under the demo agreement. The two-day guarantee is already satisfied.

## Agreement and draft behaviour

- **Hire Agreements** records the basis, provider, term, starting rate, fuel and operator inclusions, paid idle and breakdown rules, guarantee, mobilisation, deductions and optional GST code. Enter further rates as comma-separated pairs such as `2026-12-15 10200`. Effective dates must increase within the agreement. Approved schedules remain immutable. Later terms can be set in a new non-overlapping agreement.
- **Rent draft** shows one card per approved agreement for the selected month and project. The server calculates the full period. The offline draft queue retains the request for reconnection. Submission still requires an online review. A second save reopens the same draft. Previously approved historical bills remain intact.
- **My Work** receives the Project Manager task. The existing STANDARD_PROJECT protocol continues through Finance and Project Director and retains its configured high-value escalation. Only final approval releases the existing plant.hire.approved event to the Accounts posting queue. No payment is made here.
- If a shift is certified after saving, a stale calculation is blocked. Return an in-review bill to its maker, use Edit and Refresh draft, then resubmit. The workflow starts a new review cycle using the server-calculated amount. The test verifies the revised ₹36,521 in the manager's personal work queue.

## Server and controls

Migration `20261221090000_plant_rent` adds plant_rent_rules, plant_hire_rates with effective_from, and plant_rent_drafts with a unique agreement and month. The calculation and its source references are stored with the existing numbered plant_actions document. The paired down migration is for unused installations.

POST `/api/v1/plant/hire-bills/preview` and the existing `/api/v1/plant/entries/hire-bill` create, edit and submit operations enforce project scope, ff.plant.p1706, plant.fleet.costs, plant.machine.create and the new plant.hire_bill.create permission. PMSUP and PLANTMGR are its default makers. Reviewers retain read access. Idempotency retries return the same response. A different create for the same month returns 409 with the existing ID.

## Calculation choices for review

An hourly agreement pays working hours plus permitted idle and breakdown time. Daily agreements pay at most once per eligible date. Monthly rates are prorated by the configured working days, capped at one month. A minimum applies only when there is payable certified time. Any shortfall uses the opening rate for that billing period. Mobilisation applies to the first agreement month. Deductions apply to each bill before GST. The GST lookup uses the last day covered by the bill. Amounts are calculated in integer paise and hours in thousandths.

Demo roles on NH-44 let Srinu M verify rig shifts and Prasad N certify them. Separate people are still mandatory for these steps. Existing demo installations with an approved December bill retain it. The example above uses a fresh demo database.

## Verification

A fresh demo database accepted 72 migrations. The second demo seed wrote zero rows. Database integrity, foreign keys and the audit chain passed. Database lint covered 176 tables. The permission audit covered 490 registered method and path pairs, 34 roles and 114 permissions. All 59 foundation checks passed.

All 232 server and unit tests and all 303 browser tests passed, including reruns. The browser groups covered 111 general cases and 192 route cases, including all 15 Machinery scenarios. Two server connection resets cleared on isolated reruns. One mobile fleet check and four HR checks passed after timing out under load. Three Print Settings cases passed after updating the expected list to include Machinery reports. Lint, type checking, the production build and bundle checks passed.

The Step 07 reference pictures were unavailable. The screens follow the written requirements and the existing compact workdesk layout. Chromium checks use 360, 390, 768 and 1280 px with standard and XL text, including 44 px touch targets and horizontal overflow checks. These checks use simulated viewports.

## Screenshots

- [Agreements 1280](fresh-ui/084/agreements-1280.png)
- [Agreements 360](fresh-ui/084/agreements-360.png)
- [Agreements 390](fresh-ui/084/agreements-390.png)
- [Agreements 768](fresh-ui/084/agreements-768.png)
- [Approval 1280](fresh-ui/084/approval-1280.png)
- [Approval 360](fresh-ui/084/approval-360.png)
- [Approval 390](fresh-ui/084/approval-390.png)
- [Approval 768](fresh-ui/084/approval-768.png)
- [Rent 1280](fresh-ui/084/rent-1280.png)
- [Rent 360](fresh-ui/084/rent-360.png)
- [Rent 390](fresh-ui/084/rent-390.png)
- [Rent 768](fresh-ui/084/rent-768.png)
- [Saved 1280](fresh-ui/084/saved-1280.png)
- [Saved 360](fresh-ui/084/saved-360.png)
- [Saved 390](fresh-ui/084/saved-390.png)
- [Saved 768](fresh-ui/084/saved-768.png)
- [Terms 1280](fresh-ui/084/terms-1280.png)
- [Terms 360](fresh-ui/084/terms-360.png)
- [Terms 390](fresh-ui/084/terms-390.png)
- [Terms 768](fresh-ui/084/terms-768.png)

Visual approval: pending with the owner
