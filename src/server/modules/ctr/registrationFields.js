import { can } from "../../platform/authz/index.js";
import { audit } from "../../platform/audit/index.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { constitutions, gstStates } from "../../../shared/subcontracts.js";
import {
  checklist,
  registerRight,
  tradeUnits,
} from "../../../shared/registration.js";
import { settingOf } from "./values.js";
import { offset } from "../updates/store.js";
import { openNumber, sealNumber } from "../fin/kinds.js";
import { conflict, linked } from "../mdm/partnerMaster.js";
export const requests = "ctr_subcontractor_requests",
  firms = "ctr_subcontractors";
export const rulesOf = (s, p) => settingOf(s, p, "ctr.sub.documents");
export const fullAccess = (a, p) =>
  can(a, registerRight, { projectId: p }) ||
  a.roles.some(
    (r) =>
      ["ACCMGR", "CFO"].includes(r.code) && (!r.projectId || r.projectId === p),
  );
// The account number of a form is kept closed, with its last four digits beside
// it. A form of an earlier edition may still hold the number itself.
export function writeForm(s, { accountNumber, ...f }) {
  return JSON.stringify({
    ...f,
    ...(accountNumber && {
      accountLast4: accountNumber.slice(-4),
      accountSealed: sealNumber(s.deps, accountNumber),
    }),
  });
}
export function readForm(s, json) {
  const { accountSealed, accountLast4, ...f } = JSON.parse(json);
  if (!accountSealed) return f;
  const accountNumber = openNumber(s.deps, accountSealed);
  // A number that this server cannot open stays closed and is not lost.
  return accountNumber === null
    ? { ...f, accountLast4, accountSealed }
    : { ...f, accountNumber };
}
const mask = (v) => (v ? "•••• " + v.slice(-4) : "");
export function masked({ accountSealed, accountLast4, ...f }) {
  return {
    ...f,
    pan: mask(f.pan),
    accountNumber: mask(f.accountNumber || accountLast4),
    gst: (f.gst || []).map((r) => ({ ...r, gstin: mask(r.gstin) })),
  };
}
const safe = (r) =>
  r && {
    ...r,
    ...(r.proposal && { proposal: masked(JSON.parse(r.proposal)) }),
    ...(r.pan && { pan: mask(r.pan) }),
    ...(r.gstin && { gstin: mask(r.gstin) }),
  };
export function persist(g, table, fields, old = null, id) {
  const key = g.s.save(table, fields, old, id, false);
  audit(g.deps.db)(g.actor, {
    entity: table,
    entityId: key,
    action: old ? "update" : "create",
    before: safe(old),
    after: safe(g.s.find(table, key)),
  });
  return key;
}
export const openRequest = (s, id) =>
  s.one(
    "SELECT * FROM ctr_subcontractor_requests WHERE company_id=? AND subcontractor_id=? AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL",
    s.c,
    id,
  );
export const columns = (f) => ({
  constitution: f.constitution || "OTHER",
  pan_status: f.panSeen ? "SEEN" : "NOT_SEEN",
  pan: f.pan || null,
  gst_status: f.gstStatus || "NOT_REGISTERED",
  gst_state: f.gst?.[0]?.state || null,
  gstin: f.gst?.[0]?.gstin || null,
  trades: JSON.stringify(f.trades || []),
  projects: JSON.stringify(f.projects),
  city: f.city || null,
  state_name: f.state || null,
  msme_category: f.msmeCategory || null,
  msme_no: f.msmeNo || null,
  labour_licence_no: f.licenceNo || null,
  labour_licence_to: f.licenceTo || null,
  pf_code: f.pfCode || null,
  esi_code: f.esiCode || null,
  bocw_no: f.bocwNo || null,
  compensation_policy_no: f.policyNo || null,
  compensation_policy_to: f.policyTo || null,
  lower_tds_no: f.lowerNo || null,
  lower_tds_bp: f.lowerBp ?? null,
  lower_tds_limit_paise: f.lowerLimitPaise ?? null,
  lower_tds_from: f.lowerFrom || null,
  lower_tds_to: f.lowerTo || null,
});
export function application(s, r) {
  const q = s.find(requests, JSON.parse(r.categories).requestId || r.id);
  if (q) return readForm(s, q.proposal);
  return {
    name: s.find("mdm_catalog", r.partner_id).name,
    projects: JSON.parse(r.projects),
    trades: JSON.parse(r.trades),
    constitution: r.constitution,
    pan: r.pan,
    panSeen: r.pan_status === "SEEN",
    gstStatus: r.gst_status,
    gst: r.gstin ? [{ gstin: r.gstin, state: r.gst_state }] : [],
    city: r.city,
    state: r.state_name,
    licenceTo: r.labour_licence_to,
    policyTo: r.compensation_policy_to,
    msmeCategory: r.msme_category,
  };
}
export function duplicate(s, f, id = "", partner = "") {
  const accounts = new Set((f.gst || []).map((r) => r.gstin).filter(Boolean)),
    own =
      partner ||
      (id &&
        s.one(
          "SELECT p.code FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE r.company_id=? AND r.id=?",
          s.c,
          id,
        )?.code) ||
      "";
  const rows = s.all(
    "SELECT r.id,r.pan,r.gstin,p.name,p.code,q.proposal FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id LEFT JOIN ctr_subcontractor_requests q ON q.subcontractor_id=r.id AND q.deleted_at IS NULL AND (q.id=json_extract(r.categories,'$.requestId') OR q.state IN ('DRAFT','SUBMITTED','RETURNED')) WHERE r.company_id=? AND r.id<>? AND r.deleted_at IS NULL",
    s.c,
    id,
  );
  for (const row of rows) {
    const b = readForm(s, row.proposal || "{}");
    const key =
      f.pan && [row.pan, b.pan].includes(f.pan)
        ? "PAN"
        : accounts.has(row.gstin) || b.gst?.some((v) => accounts.has(v.gstin))
          ? "GSTIN"
          : f.accountNumber && b.accountNumber === f.accountNumber
            ? "Bank account"
            : "";
    if (key && !(own && linked(s, own, row.code)))
      return key + " already used by " + (b.name || row.name);
  }
  // Suppliers and consultants are on the partner master only.
  return conflict(s.deps, s, own, {
    pan: f.pan,
    gstins: [...accounts],
    account:
      f.accountNumber && f.ifsc
        ? {
            ifsc: f.ifsc,
            last4: f.accountNumber.slice(-4),
            number: f.accountNumber,
          }
        : null,
  });
}
const textFields =
  "name tradeName constitution address state city pin siteAddress cin msmeNo msmeCategory pan panName gstStatus lowerNo accountName accountNumber ifsc bank branch licenceNo issuer pfCode esiCode bocwNo insurer policyNo safetyOfficer accidentNotes regions reference1 reference2 workload class";
const people =
  "name mobile designation email signMeasurements acknowledgeDebit";
const rows = {
  gst: "state gstin from",
  manpower: "trade skilled semiSkilled unskilled",
  machines: "machine count",
  turnover: "year valuePaise",
  works: "client project year valuePaise",
  rates: "trade item unit ratePaise validTo",
};
const numeric =
  "started lowerBp lowerLimitPaise workers covered accidents workloadPaise skilled semiSkilled unskilled count year valuePaise ratePaise".split(
    " ",
  );
const days = "from validTo lowerFrom lowerTo licenceTo policyTo".split(" ");
const logical = ["panSeen", "signMeasurements", "acknowledgeDebit"];
const record = (v) => v && typeof v === "object" && !Array.isArray(v);
function clean(v, keys) {
  check(record(v), 422, "Check the entry");
  const result = {};
  for (const k of keys) {
    const x = v[k];
    if (x == null || x === "") continue;
    if (numeric.includes(k))
      check(Number.isSafeInteger(x) && x >= 0, 422, "Check " + k);
    else if (logical.includes(k)) check(typeof x === "boolean");
    else if (days.includes(k)) check(date(x), 422, "Check date");
    else check(typeof x === "string" && x.length <= 500, 422, "Check " + k);
    result[k] = typeof x === "string" ? x.trim() : x;
  }
  return result;
}
export function normalize(g, input, id, partner = "") {
  const { s, projectId: p } = g,
    f = clean(input, [
      ...textFields.split(" "),
      ...numeric.slice(0, 7),
      ...days.slice(2),
      "panSeen",
    ]);
  for (const k of ["owner", "site", "accounts"]) {
    const r = (f[k] = clean(input[k] ?? {}, people.split(" ")));
    if (r.mobile) check(/^\+?\d{8,15}$/.test(r.mobile), 422, "Check mobile");
    if (r.email)
      check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email), 422, "Check email");
  }
  for (const [k, keys] of Object.entries(rows)) {
    check(!input[k] || (Array.isArray(input[k]) && input[k].length <= 100));
    f[k] = (input[k] || []).map((x) => clean(x, keys.split(" ")));
  }
  for (const k of ["projects", "trades", "approvedTrades"]) {
    const values = input[k] ?? (k === "projects" ? [p] : []);
    check(
      Array.isArray(values) &&
        values.every(valid) &&
        new Set(values).size === values.length,
    );
    f[k] = values;
  }
  check(
    f.projects[0] === p &&
      f.projects.every(
        (projectId) =>
          can(g.actor, registerRight, { projectId }) &&
          s.one(
            "SELECT 1 FROM proj_projects WHERE code=? AND company_id=? AND deleted_at IS NULL",
            projectId,
            s.c,
          ),
      ),
    403,
    "Project access required",
  );
  check(
    f.trades.every((t) => Object.hasOwn(tradeUnits, t)) &&
      f.approvedTrades.every((t) => f.trades.includes(t)),
    422,
    "Choose approved trades from capability",
  );
  for (const r of [...f.rates, ...f.manpower])
    check(
      !r.trade || f.trades.includes(r.trade),
      422,
      "Choose a trade in capability",
    );
  for (const r of f.rates)
    check(
      !r.unit || tradeUnits[r.trade]?.includes(r.unit),
      422,
      "Check trade unit",
    );
  if (f.constitution) check(Object.hasOwn(constitutions, f.constitution));
  if (f.gstStatus) check(Object.hasOwn(gstStates, f.gstStatus));
  if (f.msmeCategory)
    check(["MICRO", "SMALL", "MEDIUM"].includes(f.msmeCategory));
  if (f.class) check(["A", "B", "C"].includes(f.class));
  if (f.pin) check(/^\d{6}$/.test(f.pin), 422, "Check PIN");
  if (f.accountNumber)
    check(/^\d{5,34}$/.test(f.accountNumber), 422, "Check bank account");
  if (f.ifsc)
    check(
      /^[A-Z]{4}0[A-Z0-9]{6}$/.test((f.ifsc = f.ifsc.toUpperCase())),
      422,
      "Check IFSC",
    );
  if (f.pan)
    check(
      /^[A-Z]{5}\d{4}[A-Z]$/.test((f.pan = f.pan.toUpperCase())),
      422,
      "Check PAN",
    );
  if (f.gstStatus !== "REGISTERED") f.gst = [];
  const states = new Set(),
    ids = new Set();
  for (const r of f.gst) {
    if (r.gstin)
      check(
        /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(
          (r.gstin = r.gstin.toUpperCase()),
        ),
        422,
        "Check GSTIN",
      );
    if (r.gstin) {
      check(!ids.has(r.gstin), 422, "Enter each GSTIN once");
      ids.add(r.gstin);
    }
    if (r.state) {
      check(
        !states.has(r.state.toLowerCase()),
        422,
        "One GST certificate per state",
      );
      states.add(r.state.toLowerCase());
    }
  }
  check(
    (f.lowerBp ?? 0) <= 10000 &&
      f.lowerLimitPaise !== 0 &&
      (!f.lowerFrom || !f.lowerTo || f.lowerTo >= f.lowerFrom),
    422,
    "Check lower deduction certificate",
  );
  f.documents = {};
  for (const { key } of checklist(f, rulesOf(s, p)))
    if (input.documents?.[key])
      f.documents[key] = clean(input.documents[key], ["fileId", "validTo"]);
  // Where a number of the partner master came from, as long as it is that one.
  if (input.accountFrom && input.accountNumber === f.accountNumber)
    f.accountFrom = String(input.accountFrom).slice(0, 40);
  const clash = duplicate(s, f, id, partner);
  check(!clash, 422, clash);
  return f;
}
export const statusOn = (day, end) =>
  !end ? "" : end < day ? "Expired" : end <= offset(day, 30) ? "Due" : "Valid";
export const documents = (s, p, f, day) =>
  checklist(f, rulesOf(s, p)).map((d) => ({
    ...d,
    status: statusOn(day, d.validTo) || (d.fileId ? "Filed" : "Missing"),
  }));
