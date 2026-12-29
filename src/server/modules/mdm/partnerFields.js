import {
  bankActions,
  formats,
  gstPan,
  gstStateNames,
  gstinStates,
  holderOf,
  msmeCategories,
  partnerAccountTypes,
  partnerPapers,
} from "../../../shared/partners.js";
import { check, valid } from "../eng/validators.js";
import { sealNumber } from "../fin/kinds.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
// What a person types for a partner, checked and in one form.
const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const words = (v, label, max = 200) => {
  check(
    v == null || (typeof v === "string" && v.trim().length <= max),
    422,
    "Check " + label,
  );
  return (v ?? "").trim();
};
const number = (v, label) => words(v, label, 40).toUpperCase();
const day = (v, label) => {
  check(!v || date(v), 422, "Check " + label);
  return v || "";
};
const only = (v, keys, label) => {
  check(plain(v), 422, "Check " + label);
  const extra = Object.keys(v).find((k) => !keys.includes(k));
  check(!extra, 422, "Unknown field " + extra);
};
// The numbers of the demo start with DEMO and belong to nobody.
const demoPan = (deps, pan) => !!deps.config.demo && pan.startsWith("DEMO");
export const paper = (v, label) => {
  if (!v?.fileId) return null;
  check(valid(v.fileId), 422, "Check " + label);
  return { fileId: v.fileId, name: words(v.name, label) };
};
export function statutory(deps, s, v, prior) {
  only(
    v,
    [
      "legalName",
      "pan",
      "gstins",
      "tan",
      "msme",
      "companyNo",
      "ldc",
      "documents",
    ],
    "the tax details",
  );
  const on = (code) => s.option("mdm.opt." + code),
    now = today(deps),
    pan = number(v.pan, "the PAN"),
    legalName = words(v.legalName, "the legal name");
  check(
    pan || !on("pan_required"),
    422,
    "Enter the PAN of the partner",
  );
  check(!pan || formats.pan.test(pan), 422, "Check the PAN");
  check(
    !pan || holderOf(pan) || demoPan(deps, pan),
    422,
    "The fourth letter of the PAN names no kind of holder",
  );
  check(!pan || legalName, 422, "Enter the legal name as on the PAN");
  check(
    v.gstins == null || (Array.isArray(v.gstins) && v.gstins.length <= 40),
    422,
    "Check the GSTIN",
  );
  const gstins = (v.gstins ?? []).map((g) => {
    only(
      g,
      ["gstin", "stateCode", "tradeName", "status", "checkedOn"],
      "the GSTIN",
    );
    const gstin = number(g.gstin, "the GSTIN"),
      stateCode = gstin.slice(0, 2);
    check(
      formats.gstin.test(gstin) && Object.hasOwn(gstStateNames, stateCode),
      422,
      "Check the GSTIN",
    );
    check(
      !pan || gstPan(gstin) === pan,
      422,
      "The PAN inside the GSTIN is not the PAN of the partner",
    );
    check(
      Object.hasOwn(gstinStates, g.status ?? "ACTIVE"),
      422,
      "Choose the status of the GSTIN",
    );
    const checkedOn = day(g.checkedOn, "the date the GSTIN was checked");
    check(
      checkedOn <= now,
      422,
      "The date the GSTIN was checked cannot be in the future",
    );
    return {
      gstin,
      stateCode,
      tradeName: words(g.tradeName, "the trade name"),
      status: g.status ?? "ACTIVE",
      checkedOn,
    };
  });
  check(
    new Set(gstins.map((g) => g.gstin)).size === gstins.length,
    422,
    "Enter each GSTIN once",
  );
  check(
    new Set(gstins.map((g) => gstPan(g.gstin))).size <= 1,
    422,
    "The GSTINs belong to different PANs",
  );
  const tan = number(v.tan, "the TAN"),
    companyNo = number(v.companyNo, "the CIN or LLPIN");
  check(!tan || formats.tan.test(tan), 422, "Check the TAN");
  check(
    !companyNo ||
      formats.cin.test(companyNo) ||
      formats.llpin.test(companyNo),
    422,
    "Check the CIN or LLPIN",
  );
  // A part that is switched off keeps what it had and takes nothing new.
  const msme = !on("msme_flag") ? prior?.msme : msmeOf(v.msme, now),
    ldc = !on("ldc_tracking") ? prior?.ldc : ldcOf(s, v.ldc),
    documents = {};
  check(!ldc || pan, 422, "A lower deduction certificate needs the PAN");
  check(v.documents == null || plain(v.documents), 422, "Check the papers");
  for (const [key, label] of Object.entries(partnerPapers)) {
    const file = paper(v.documents?.[key], label);
    if (file) documents[key] = file;
  }
  return {
    legalName,
    pan,
    gstins,
    tan,
    companyNo,
    ...(msme && { msme }),
    ...(ldc && { ldc }),
    documents,
  };
}
function msmeOf(v, now) {
  if (v == null || !Object.values(v).some(Boolean)) return null;
  only(v, ["no", "category", "certifiedOn"], "the MSME details");
  const no = number(v.no, "the Udyam number"),
    certifiedOn = day(v.certifiedOn, "the date of the Udyam certificate");
  check(formats.msme.test(no), 422, "Check the Udyam number");
  check(
    Object.hasOwn(msmeCategories, v.category ?? ""),
    422,
    "Choose Micro, Small or Medium",
  );
  check(
    certifiedOn && certifiedOn <= now,
    422,
    "Check the date of the Udyam certificate",
  );
  return { no, category: v.category, certifiedOn };
}
function ldcOf(s, v) {
  if (v == null || !Object.values(v).some((x) => x != null && x !== ""))
    return null;
  only(
    v,
    ["no", "section", "rateBp", "from", "to", "limitPaise"],
    "the lower deduction certificate",
  );
  const no = number(v.no, "the certificate number"),
    from = day(v.from, "the dates of the certificate"),
    to = day(v.to, "the dates of the certificate");
  check(no, 422, "Enter the number of the certificate");
  check(
    s.one(
      "SELECT 1 FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND code=? AND deleted_at IS NULL",
      s.c,
      typeof v.section === "string" ? v.section : "",
    ),
    422,
    "Choose an active TDS section",
  );
  check(
    Number.isSafeInteger(v.rateBp) && v.rateBp >= 0 && v.rateBp <= 10000,
    422,
    "Enter the rate of the certificate",
  );
  check(from && to && from <= to, 422, "Check the dates of the certificate");
  check(
    Number.isSafeInteger(v.limitPaise) && v.limitPaise > 0,
    422,
    "Enter the limit amount of the certificate",
  );
  return {
    no,
    section: v.section,
    rateBp: v.rateBp,
    from,
    to,
    limitPaise: v.limitPaise,
  };
}
export const ifscMaster = (s, ifsc) =>
  s.one(
    "SELECT bank,branch FROM mdm_banks WHERE company_id=? AND ifsc=? AND state='ACTIVE' AND deleted_at IS NULL",
    s.c,
    ifsc,
  );
// `held` is what the request has already: a number is not typed again when the
// request comes back for another correction.
export function bankChange(deps, s, v, accounts, held) {
  check(plain(v), 422, "Check the bank account");
  const action = v.action ?? "ADD";
  check(Object.hasOwn(bankActions, action), 422, "Check the bank account");
  if (action !== "ADD") {
    const r = accounts.find((b) => b.id === v.bankId && b.state === "ACTIVE");
    check(r, 422, "Choose a bank account of this partner");
    check(
      action === "STOP" || !r.is_primary,
      422,
      "This is the main account already",
    );
    check(
      action === "PRIMARY" ||
        !r.is_primary ||
        accounts.filter((b) => b.state === "ACTIVE").length === 1,
      422,
      "Choose another main account first",
    );
    return { action, bankId: r.id, ...shown(r) };
  }
  only(
    v,
    [
      "action",
      "holder",
      "ifsc",
      "bank",
      "branch",
      "type",
      "accountNumber",
      "primary",
      "proof",
    ],
    "the bank account",
  );
  const ifsc = number(v.ifsc, "the IFSC"),
    typed = v.accountNumber,
    known = formats.ifsc.test(ifsc) && ifscMaster(s, ifsc),
    holder = words(v.holder, "the account holder"),
    bank = known?.bank ?? words(v.bank, "the bank", 100),
    branch = known?.branch ?? words(v.branch, "the branch", 100),
    proof = paper(v.proof, "the cancelled cheque");
  check(formats.ifsc.test(ifsc), 422, "Check the IFSC");
  check(holder, 422, "Enter the name of the account holder");
  check(bank && branch, 422, "Enter the bank and the branch");
  check(
    Object.hasOwn(partnerAccountTypes, v.type ?? ""),
    422,
    "Choose the type of account",
  );
  check(
    typed ? formats.account.test(typed) : held?.sealed,
    422,
    "Enter the account number, 9 to 18 digits",
  );
  check(proof, 422, "Attach the cancelled cheque or the bank letter");
  return {
    action,
    holder,
    ifsc,
    bank,
    branch,
    type: v.type,
    primary: accounts.every((b) => b.state !== "ACTIVE") || v.primary !== false,
    proof,
    last4: typed ? typed.slice(-4) : held.last4,
    sealed: typed ? sealNumber(deps, typed) : held.sealed,
  };
}
export const shown = (r) => ({
  holder: r.holder,
  ifsc: r.ifsc,
  bank: r.bank,
  branch: r.branch,
  type: r.account_type,
  last4: r.number_last4,
});
