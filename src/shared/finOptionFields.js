import { expenseHeads } from "./payables.js";
// The light part of the options of Accounts: the page, the right and the fields.
// It loads with every finance page; the options themselves load with their page.
export const settingsPath = "/finance/settings/accounts",
  settingsRight = "fin.settings.edit",
  settingsFlag = "ff.fin.p2316",
  optionKind = "ACCOUNTS_OPTION";
export const portals = {
  gstPortal: "GST portal",
  eInvoice: "E-invoice portal",
  eWayBill: "E-way bill portal",
  gstinCheck: "GSTIN check",
};
export const portalModes = { MOCK: "Mock", SANDBOX: "Sandbox", LIVE: "Live" };
export const standards = { AS: "AS", IND_AS: "Ind AS" };
export const revenueMethods = {
  INPUT: "Input (cost to cost)",
  OUTPUT: "Output (work certified or surveyed)",
};
export const creditChoices = {
  ELIGIBLE: "Eligible",
  BLOCKED: "Blocked",
};
export const provisionMethods = {
  SIMPLE: "Simple: a share of the pay each month",
  ACTUARIAL: "By the report of the actuary",
};
// The fields that an option can hold. A share is in basis points, money in paise.
export const optionFields = {
  on: { type: "SWITCH", label: "Switched on" },
  standard: { type: "CHOICE", label: "Accounting standard", choices: standards },
  method: { type: "CHOICE", label: "Revenue over time", choices: revenueMethods },
  quantityBp: { type: "SHARE", label: "Quantity tolerance (%)" },
  ratePaise: { type: "MONEY", label: "Rate tolerance (₹)" },
  toleranceBp: { type: "SHARE", label: "Tolerance (%)" },
  // Retention (ERP-169)
  discountBp: { type: "SHARE", label: "Discount rate a year (%)" },
  // Supplier bills (ERP-164)
  fromPaise: { type: "MONEY", label: "From this amount (₹)" },
  days: { type: "DAYS", label: "Days" },
  // What is set aside with the payroll (ERP-177)
  provision: { type: "CHOICE", label: "Gratuity and leave", choices: provisionMethods },
  gratuityBp: { type: "SHARE", label: "Gratuity, share of the gross pay (%)" },
  leaveBp: { type: "SHARE", label: "Leave, share of the gross pay (%)" },
  bonusBp: { type: "SHARE", label: "Bonus, share of the gross pay (%)" },
  // Budget alerts (ERP-182)
  watchBp: { type: "SHARE", label: "Watch from (%)" },
  warnBp: { type: "SHARE", label: "Warn from (%)" },
  overBp: { type: "SHARE", label: "Over from (%)" },
  ...Object.fromEntries(
    Object.entries(expenseHeads).map(([key, { label }]) => [
      "itc" + key,
      { type: "CHOICE", label, choices: creditChoices },
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(portals).map(([key, label]) => [
      key,
      { type: "CHOICE", label, choices: portalModes },
    ]),
  ),
};
// A record of a change request names the option and, under the company, the
// project or the GST registration.
const mark = " · ";
export const recordKey = (key, place) => (place ? key + mark + place : key);
export function readRecordKey(record) {
  const [key, place = null, ...rest] = String(record).split(mark),
    level = place && (/^\d{2}[A-Z0-9]{13}$/.test(place) ? "GSTIN" : "PROJECT");
  return { key, place: rest.length ? "" : place, level };
}
