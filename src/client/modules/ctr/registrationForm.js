import { constitutions, gstStates } from "../../../shared/subcontracts";
import { tradeUnits } from "../../../shared/registration";
import { cash } from "../../../shared/rupees";
import { fullDate } from "../fin/words";
export const pct = (bp) =>
  bp == null
    ? "Pending confirmation"
    : (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";
export const roles = {
  owner: "Owner or partner",
  site: "Site in-charge",
  accounts: "Accounts person",
};
export const lists = {
  gst: "GST registration",
  manpower: "Manpower",
  machines: "Machines",
  turnover: "Turnover",
  works: "Past works",
  rates: "Indicative rates",
};
export const columns = {
  firm: {
    name: "Legal name*",
    tradeName: "Trade name",
    constitution: "Constitution*",
    started: "Year started",
    address: "Registered address*",
    city: "City",
    state: "State*",
    pin: "PIN*",
    siteAddress: "Site office address",
    cin: "CIN or LLPIN",
    msmeNo: "Udyam number",
    msmeCategory: "MSME category",
  },
  people: {
    name: "Name",
    designation: "Designation",
    mobile: "Mobile",
    email: "Email",
    signMeasurements: "Sign measurements",
    acknowledgeDebit: "Acknowledge debit notes",
  },
  tax: {
    pan: "PAN*",
    panName: "Name on PAN*",
    panSeen: "PAN seen",
    gstStatus: "GST status*",
  },
  gst: { gstin: "GSTIN*", state: "GST state*", from: "Active from*" },
  lower: {
    lowerNo: "Certificate number",
    lowerBp: "Rate (%)",
    lowerLimitPaise: "Limit (₹)",
    lowerFrom: "From",
    lowerTo: "Valid to",
  },
  bank: {
    accountName: "Account name*",
    accountNumber: "Account number*",
    ifsc: "IFSC*",
    bank: "Bank*",
    branch: "Branch*",
  },
  licence: {
    licenceNo: "Licence number",
    issuer: "Issued by",
    workers: "Workers allowed",
    licenceTo: "Licence valid to",
    pfCode: "PF code",
    esiCode: "ESI code",
    bocwNo: "BOCW registration",
  },
  insurance: {
    insurer: "Insurer",
    policyNo: "Policy number",
    covered: "Workers covered",
    policyTo: "Policy valid to",
    safetyOfficer: "Safety officer",
    accidents: "Accidents in 3 years",
    accidentNotes: "Accident details",
  },
  capability: {
    trades: "Trades*",
    regions: "Regions served",
    reference1: "First reference",
    reference2: "Second reference",
    workload: "Current workload",
    workloadPaise: "Workload value (₹)",
  },
  manpower: {
    trade: "Trade",
    skilled: "Skilled",
    semiSkilled: "Semi-skilled",
    unskilled: "Unskilled",
  },
  machines: { machine: "Machine", count: "Number owned" },
  turnover: { year: "Year", valuePaise: "Value (₹)" },
  works: {
    client: "Client",
    project: "Project",
    year: "Year",
    valuePaise: "Value (₹)",
  },
  rates: {
    trade: "Trade",
    item: "Item",
    unit: "Unit",
    ratePaise: "Rate (₹)",
    validTo: "Valid to",
  },
  limits: {
    class: "Class*",
    approvedTrades: "Approved trades*",
    projects: "Projects*",
  },
};
export const layout = [
  ["firm"],
  Object.keys(roles),
  ["tax", "gst", "lower"],
  ["bank"],
  ["licence", "insurance"],
  ["capability", "manpower", "machines", "turnover", "works"],
  ["rates"],
  ["limits"],
];
export const proofSection = {
  udyam: 0,
  deed: 0,
  panCard: 2,
  gst: 2,
  lower: 2,
  cheque: 3,
  licence: 4,
  insurance: 4,
  pf: 4,
  esi: 4,
  completion: 5,
};
export const names = {
  constitution: constitutions,
  gstStatus: gstStates,
  msmeCategory: { MICRO: "Micro", SMALL: "Small", MEDIUM: "Medium" },
  class: { A: "A", B: "B", C: "C" },
};
export const type = (k) =>
  ["signMeasurements", "acknowledgeDebit", "panSeen"].includes(k)
    ? "checkbox"
    : [
          "from",
          "lowerFrom",
          "lowerTo",
          "licenceTo",
          "policyTo",
          "validTo",
        ].includes(k)
      ? "date"
      : k.endsWith("Paise") || k === "lowerBp"
        ? "decimal"
        : "started year skilled semiSkilled unskilled count workers covered accidents"
              .split(" ")
              .includes(k)
          ? "number"
          : k === "mobile"
            ? "tel"
            : k === "email"
              ? "email"
              : "text";
export function shown(k, v, t) {
  if (Array.isArray(v)) return v.map((x) => t(x)).join(", ");
  if (v == null || v === "") return "";
  if (typeof v === "boolean") return t(v ? "Yes" : "No");
  if (type(k) === "date") return fullDate(v);
  if (k === "lowerBp") return pct(v);
  if (k.endsWith("Paise")) return cash(v);
  return names[k] ? t(names[k][v]) : String(v);
}
export const label = (t, l) =>
  t(l.replace("*", "")) + (l.endsWith("*") ? " *" : "");
export const choices = (k, f, r, data) =>
  ({
    constitution: constitutions,
    gstStatus: gstStates,
    class: names.class,
    msmeCategory: names.msmeCategory,
    trades: Object.keys(tradeUnits),
    approvedTrades: f.trades || [],
    projects: Object.fromEntries(data.projects.map((p) => [p.code, p.name])),
    trade: f.trades || [],
    unit: tradeUnits[r.trade] || [],
  })[k];
