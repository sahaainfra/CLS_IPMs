// The tax numbers and the bank accounts of a partner. The partner master is the
// one place for them: subcontracts, payables, payments, TDS and the portal read
// from here.
export const partnerChange = "MDM_PARTNER_CHANGE",
  partnerView = "mdm.partner.edit",
  statutoryEdit = "mdm.partner.statutory.edit",
  bankEdit = "mdm.partner.bank.edit",
  fullNumber = "mdm.partner.bank.view_full",
  groupLink = "mdm.partner.group.link",
  // Who keeps the bank accounts of the company also checks those of a partner.
  bankCheck = "fin.bank.manage";
export const statutoryPath = "/admin/partners/statutory",
  changesPath = "/admin/partners/changes",
  partnerOptionsPath = "/admin/partners/settings";
export const partnerOptions = [
  ["mdm.opt.pan_required", "PAN is required"],
  ["mdm.opt.msme_flag", "MSME details"],
  ["mdm.opt.ldc_tracking", "Lower deduction certificates"],
  ["mdm.opt.bank_check", "Bank account check"],
].map(([key, label]) => ({ key, label }));
export const coolingKey = "fin.pay.cooling_days",
  coolingDefault = 7;
// The fourth letter of a PAN says who holds it.
export const holderTypes = {
  P: "Individual",
  C: "Company",
  H: "Hindu undivided family",
  F: "Firm or LLP",
  A: "Association of persons",
  T: "Trust",
  B: "Body of individuals",
  L: "Local authority",
  J: "Artificial juridical person",
  G: "Government",
};
export const holderOf = (pan) => holderTypes[pan?.[3]] ?? "";
export const formats = {
  pan: /^[A-Z]{5}\d{4}[A-Z]$/,
  gstin: /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/,
  tan: /^[A-Z]{4}\d{5}[A-Z]$/,
  msme: /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/,
  cin: /^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/,
  llpin: /^[A-Z]{3}-\d{4}$/,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  account: /^\d{9,18}$/,
};
export const gstPan = (gstin) => gstin?.slice(2, 12) ?? "";
// The numbers of the states in a GSTIN.
export const gstStateNames = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  10: "Bihar",
  11: "Sikkim",
  12: "Arunachal Pradesh",
  13: "Nagaland",
  14: "Manipur",
  15: "Mizoram",
  16: "Tripura",
  17: "Meghalaya",
  18: "Assam",
  19: "West Bengal",
  20: "Jharkhand",
  21: "Odisha",
  22: "Chhattisgarh",
  23: "Madhya Pradesh",
  24: "Gujarat",
  26: "Dadra and Nagar Haveli and Daman and Diu",
  27: "Maharashtra",
  29: "Karnataka",
  30: "Goa",
  31: "Lakshadweep",
  32: "Kerala",
  33: "Tamil Nadu",
  34: "Puducherry",
  35: "Andaman and Nicobar Islands",
  36: "Telangana",
  37: "Andhra Pradesh",
  38: "Ladakh",
  97: "Other Territory",
};
export const gstinStates = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  CANCELLED: "Cancelled",
  COMPOSITION: "Composition scheme",
};
export const msmeCategories = {
  MICRO: "Micro|msme",
  SMALL: "Small|msme",
  MEDIUM: "Medium|msme",
};
export const partnerAccountTypes = {
  CURRENT: "Current account",
  SAVINGS: "Savings account",
  CASH_CREDIT: "Cash credit",
  OVERDRAFT: "Overdraft",
};
export const bankChecks = {
  NOT_CHECKED: "Not checked",
  NAME_MATCHES: "Name matches",
  NAME_DIFFERS: "Name differs",
  FAILED: "Check failed",
};
export const partnerPapers = {
  panCard: "PAN card",
  gst: "GST certificate",
  udyam: "Udyam certificate",
  lower: "Lower deduction certificate",
};
export const changeStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  RETURNED: "Sent back",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};
export const bankActions = {
  ADD: "New bank account",
  PRIMARY: "Other main account",
  STOP: "Stop a bank account",
};
// The badge of a paper or a number of the partner.
export const badges = {
  CHECKED: "Checked",
  EXPIRING: "Expiring",
  EXPIRED: "Expired",
  MISSING: "Missing",
  DIFFERS: "PAN and GSTIN differ",
};
export const registerFilters = {
  "": "All",
  missing: "Missing",
  expiring: "Expiring",
  waiting: "Waiting",
};
// Every field of the tax details with its words, in the order of the page.
const flat = (v) => [
  ["Legal name as on PAN", v?.legalName],
  ["PAN", v?.pan],
  ...(v?.gstins ?? []).flatMap((g, i, list) => {
    // A second GSTIN in the same state gets its own lines.
    const before = list.slice(0, i).filter((x) => x.stateCode === g.stateCode),
      place =
        " · " +
        (gstStateNames[g.stateCode] ?? g.stateCode) +
        (before.length ? " " + (before.length + 1) : "");
    return [
      ["GSTIN" + place, g.gstin],
      ["Trade name" + place, g.tradeName],
      ["GSTIN status" + place, gstinStates[g.status], "word"],
      ["GSTIN checked on" + place, g.checkedOn, "day"],
    ];
  }),
  ["TAN", v?.tan],
  ["CIN or LLPIN", v?.companyNo],
  ["Udyam number", v?.msme?.no],
  ["MSME category", msmeCategories[v?.msme?.category], "word"],
  ["Date of the Udyam certificate", v?.msme?.certifiedOn, "day"],
  ["Certificate number", v?.ldc?.no],
  ["Section", v?.ldc?.section],
  ["Rate", v?.ldc?.rateBp, "rate"],
  ["Valid from", v?.ldc?.from, "day"],
  ["Valid to", v?.ldc?.to, "day"],
  ["Limit amount", v?.ldc?.limitPaise, "money"],
  ...Object.entries(partnerPapers).map(([key, label]) => [
    label,
    v?.documents?.[key]?.name,
  ]),
];
// Old and new side by side, only what changes.
export function statutoryDifferences(before, after) {
  const was = new Map(flat(before).map((r) => [r[0], r])),
    now = new Map(flat(after).map((r) => [r[0], r]));
  return [...new Set([...was.keys(), ...now.keys()])]
    .map((label) => ({
      label,
      type: (now.get(label) ?? was.get(label))[2] ?? "text",
      old: was.get(label)?.[1] ?? "",
      new: now.get(label)?.[1] ?? "",
    }))
    .filter((r) => r.old !== r.new);
}
export const bankRows = (b) => [
  ["Account ending", b?.last4],
  ["Account holder", b?.holder],
  ["Bank", b?.bank],
  ["Branch", b?.branch],
  ["IFSC", b?.ifsc],
  ["Type of account", partnerAccountTypes[b?.type], "word"],
];
export const bankDifferences = (before, after) => {
  const now = bankRows(after);
  return bankRows(before).map(([label, old, type = "text"], i) => ({
    label,
    type,
    old: old ?? "",
    new: now[i][1] ?? "",
  }));
};
