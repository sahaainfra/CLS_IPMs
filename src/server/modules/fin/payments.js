import {
  payCreate,
  payView,
  paymentsFlag as flag,
  priorityOrder,
} from "../../../shared/payments.js";
import {
  billHolds,
  billType,
  holdOptionKey,
  matchWord,
} from "../../../shared/payables.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { heldBill } from "../ctr/approvalFacts.js";
import { settingOf } from "../ctr/values.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { apart } from "../inv/noPo.js";
import { partnerTax, payableAccount } from "../mdm/partnerMaster.js";
import { offset, store, today } from "../updates/store.js";
import {
  defaultSection,
  inStatement,
  tdsOf,
} from "./apTax.js";
import { linesOf, netOf, stand, standOf } from "./ap.js";
import { optionValue } from "./options.js";
import { subcontractor } from "./posting/parts.js";
// What the company owes and may pay: approved bills of suppliers, bills,
// advances and released retention of subcontractors. Each source says what one
// paper settles in all and what holds it. What was paid, what stands in an open
// proposal and what an advance gives back is counted here, once for all.
export function payScope(deps, a, right = payView) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, a.companyId),
    404,
    "Page unavailable",
  );
  const s = store(deps, a),
    all = s.all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    ),
    projects = all.filter((p) => can(a, right, { projectId: p.code }));
  check(projects.length, 403, "Payments access denied");
  return { deps, actor: a, s, projects, codes: projects.map((p) => p.code) };
}
/** The projects of a request: one that the person may see, or all of them. */
export function payProjects(g, asked) {
  if (!asked || asked === "all") return g.codes;
  check(g.codes.includes(asked), 403, "Payments access denied");
  return [asked];
}
// ---------- the sources ----------
/** @type {Map<string,{label:string,priority?:string,list:(g:any,codes:string[])=>any[],one:(g:any,id:string)=>any}>} */
export const sources = new Map();
/** A later step brings its own papers here, such as the statutory dues of a
 * month with `priority: "STATUTORY"`. `list` and `one` answer a paper: id, no,
 * about, project, partner {code,name}, totalPaise (what the paper settles in
 * all), taxPaise (TDS already cut on it), otherPaise (other deductions),
 * grossPaise, dueOn, receivedOn, holds [{key,words}], keptPaise (kept back for now),
 * link. */
export const registerPayable = (source, spec) => {
  sources.set(source, spec);
  return () => sources.delete(source);
};
const inList = (codes) => JSON.stringify(codes);
// GST that is not in the supplier's GSTR-2B is kept back by the option.
function gstKept(s, b, x, lines) {
  if (!optionValue(s, holdOptionKey, { gstin: b.our_gstin }).on || inStatement(s, b))
    return 0;
  const gst = lines
      .filter((l) => !l.itc_blocked)
      .reduce((n, l) => n + l.cgst_paise + l.sgst_paise + l.igst_paise, 0),
    back = x.note
      ? x.note.cgst_paise + x.note.sgst_paise + x.note.igst_paise
      : 0;
  return Math.max(0, gst - back);
}
const say = (text, v = {}) =>
  text.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));
function supplierBill(g, b) {
  const { s } = g,
    lines = linesOf(s, b.id),
    approved = b.state === "APPROVED",
    x = approved ? standOf(s, b, lines) : stand(s, b, lines),
    holds = [];
  if (!approved) {
    const held = x.holds.filter((h) => h.key !== "HAND");
    if (b.hold_reason) holds.push({ key: "DISPUTE", words: b.hold_reason });
    if (held.length)
      holds.push({
        key: held.some((h) => h.key === "PO_NOT_READY") ? "PO" : "MATCH",
        words: billHolds[held[0].key] ?? matchWord(held[0], say),
      });
    if (!holds.length) holds.push({ key: "APPROVAL", words: "" });
  }
  return {
    id: b.id,
    no: b.invoice_no,
    about: lines[0]?.description ?? "",
    project: b.project_id,
    partner: { code: b.partner_code, name: b.partner_name },
    totalPaise: netOf(b, x),
    grossPaise: b.total_paise,
    taxPaise: x.tds.tdsPaise,
    otherPaise: x.note?.total_paise ?? 0,
    day: b.invoice_date,
    receivedOn: b.received_on,
    dueOn: b.due_on ?? b.received_on,
    keptPaise: approved ? gstKept(s, b, x, lines) : 0,
    holds,
    link:
      "/finance/payables?" +
      new URLSearchParams({ project: b.project_id, id: b.id }),
  };
}
registerPayable(billType, {
  label: "Supplier bill",
  list: (g, codes) =>
    g.s
      .all(
        // What is paid in full is left out before anything of it is read.
        `SELECT * FROM fin_ap_bills b WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL AND (state='SUBMITTED' OR (state='APPROVED' AND total_paise-tds_paise
           -coalesce((SELECT sum(n.total_paise) FROM fin_ap_debit_notes n WHERE n.bill_id=b.id AND n.state<>'CANCELLED' AND n.deleted_at IS NULL),0)
           >coalesce((SELECT sum(l.settled_paise) FROM fin_pay_lines l WHERE l.company_id=b.company_id AND l.source='FIN_AP_BILL' AND l.source_id=b.id AND l.state='PAID' AND l.deleted_at IS NULL),0))) ORDER BY invoice_date,number`,
        g.s.c,
        inList(codes),
      )
      .map((b) => supplierBill(g, b)),
  one(g, id) {
    const b = g.s.find("fin_ap_bills", id);
    return b && supplierBill(g, b);
  },
});
const orderOf = (s, id) => s.find("ctr_work_orders", id);
const subPartner = (s, orderId) => {
  const o = orderOf(s, orderId);
  return subcontractor(s, o.subcontractor_id) ?? { code: "", name: o.reference };
};
function subBill(g, b) {
  const { s } = g,
    partner = subPartner(s, b.work_order_id),
    waiting = b.state !== "APPROVED",
    { hold } = waiting
      ? { hold: "" }
      : heldBill({ ...g, projectId: b.project_id }, b),
    { more, tds } = s.one(
      "SELECT coalesce(sum(CASE WHEN kind='ADD' THEN amount_paise END),0) more,coalesce(sum(CASE WHEN kind='DEDUCT' AND code='TDS' THEN amount_paise END),0) tds FROM ctr_bill_adjustments WHERE company_id=? AND bill_id=? AND deleted_at IS NULL",
      s.c,
      b.id,
    ),
    gross = b.gross_paise + more;
  return {
    id: b.id,
    no: b.reference,
    about: "RA " + b.running_no,
    project: b.project_id,
    partner,
    totalPaise: b.net_paise,
    grossPaise: gross,
    taxPaise: tds,
    otherPaise: gross - tds - b.net_paise,
    day: b.billed_on,
    receivedOn: b.approved_on ?? b.billed_on,
    dueOn: b.due_on ?? b.approved_on,
    msmeOn: b.msme_on,
    // Finance marked these amounts on the bill before payments were kept here.
    beforePaise: Math.max(
      0,
      b.paid_paise -
        s.one(
          "SELECT coalesce(sum(settled_paise),0) n FROM fin_pay_lines WHERE company_id=? AND source='CTR_SUB_BILL' AND source_id=? AND state='PAID' AND deleted_at IS NULL",
          s.c,
          b.id,
        ).n,
    ),
    keptPaise: 0,
    holds: waiting
      ? [{ key: "APPROVAL", words: "" }]
      : hold
        ? [{ key: "COMPLIANCE", words: hold }]
        : [],
    link: "/ctr/sub-bills?" + new URLSearchParams({ project: b.project_id, id: b.id }),
  };
}
registerPayable("CTR_SUB_BILL", {
  label: "Subcontractor bill",
  list: (g, codes) =>
    g.s
      .all(
        "SELECT * FROM ctr_bills WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state IN ('SUBMITTED','APPROVED') AND net_paise>paid_paise AND deleted_at IS NULL ORDER BY billed_on,reference",
        g.s.c,
        inList(codes),
      )
      .map((b) => subBill(g, b)),
  one(g, id) {
    const b = g.s.find("ctr_bills", id);
    return b && subBill(g, b);
  },
});
const simple = (table, label, about, hold) => {
  const read = (g, r) => ({
    id: r.id,
    no: r.reference,
    about,
    project: r.project_id,
    partner: subPartner(g.s, r.work_order_id),
    totalPaise: r.amount_paise,
    grossPaise: r.amount_paise,
    taxPaise: 0,
    otherPaise: 0,
    day: r.approved_on ?? r.created_at.slice(0, 10),
    receivedOn: r.approved_on ?? r.created_at.slice(0, 10),
    dueOn: r.due_on ?? r.approved_on,
    // An advance that was marked as paid by hand is not paid again.
    beforePaise:
      r.paid_on &&
      !g.s.one(
        "SELECT 1 FROM fin_pay_lines WHERE company_id=? AND source='CTR_ADVANCE' AND source_id=? AND state='PAID' AND deleted_at IS NULL",
        g.s.c,
        r.id,
      )
        ? r.amount_paise
        : 0,
    keptPaise: 0,
    holds: r.state === "APPROVED" ? [] : [hold],
    link: null,
  });
  return {
    label,
    list: (g, codes) =>
      g.s
        .all(
          `SELECT * FROM ${table} x WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND state IN ('SUBMITTED','APPROVED') AND amount_paise>0 AND deleted_at IS NULL
             AND NOT EXISTS(SELECT 1 FROM fin_pay_lines l WHERE l.company_id=x.company_id AND l.source_id=x.id AND l.state='PAID' AND l.settled_paise>=x.amount_paise AND l.deleted_at IS NULL) ORDER BY reference`,
          g.s.c,
          inList(codes),
        )
        .map((r) => read(g, r)),
    one(g, id) {
      const r = g.s.find(table, id);
      return r && read(g, r);
    },
  };
};
registerPayable(
  "CTR_ADVANCE",
  simple("ctr_advances", "Advance to a subcontractor", "Advance", {
    key: "APPROVAL",
    words: "",
  }),
);
registerPayable(
  "CTR_RETENTION",
  simple("ctr_retention_releases", "Retention released", "Retention released", {
    key: "RETENTION",
    words: "The release waits for approval",
  }),
);
// ---------- what is left ----------
const counted = (s, source, id) =>
  s.one(
    "SELECT coalesce(sum(CASE state WHEN 'PAID' THEN settled_paise END),0) paid,coalesce(sum(CASE state WHEN 'OPEN' THEN settled_paise END),0) open FROM fin_pay_lines WHERE company_id=? AND source=? AND source_id=? AND deleted_at IS NULL",
    s.c,
    source,
    id,
  );
/** Advances of a supplier in a project that no bill took back yet. What an
 * open proposal takes back is counted as taken. */
const advanceBook = (s, partnerCode, project) => {
  const r = s.one(
    `SELECT coalesce(sum(CASE WHEN source='PO_ADVANCE' AND state='PAID' THEN settled_paise END),0) given,
      coalesce(sum(CASE WHEN state IN ('OPEN','PAID') THEN recovered_paise END),0) back
     FROM fin_pay_lines WHERE company_id=? AND partner_code=? AND project_id=? AND deleted_at IS NULL`,
    s.c,
    partnerCode,
    project,
  );
  return r.given - r.back;
};
export const advanceLeft = (s, partnerCode, project) =>
  Math.max(0, advanceBook(s, partnerCode, project));
/** Whether bills took back more than the advances that still stand. */
export const overRecovered = (s, partnerCode, project) =>
  advanceBook(s, partnerCode, project) < 0;
export const criticalMark = (s, partnerCode, project, day) =>
  s.one(
    "SELECT * FROM fin_pay_critical WHERE company_id=? AND partner_code=? AND project_id=? AND ends_on>=? AND deleted_at IS NULL ORDER BY ends_on DESC LIMIT 1",
    s.c,
    partnerCode,
    project,
    day,
  ) ?? null;
// Why the account of the payee may not be paid into on that day.
function accountHold(s, code, day) {
  if (!code)
    return { key: "ACCOUNT", words: "The payee is not in the partner master" };
  const bank = payableAccount(s, code, day);
  if (bank.ready) return null;
  const change =
    /waits for approval|cooling/.test(bank.why);
  return { key: change ? "BANK" : "ACCOUNT", words: bank.why };
}
/** One paper as the run sees it on the day of payment: what is left, its
 * priority with the word, and every reason that holds it. */
export function payable(g, source, paper, day, { own = 0 } = {}) {
  const { s } = g,
    spec = sources.get(source),
    { paid, open } = counted(s, source, paper.id),
    // One open proposal for a paper: its rest comes after that one is paid.
    left =
      open > own
        ? 0
        : Math.max(0, paper.totalPaise - (paper.beforePaise ?? 0) - paid),
    facts = paper.partner.code ? partnerTax(s, paper.partner.code, day) : null,
    msme = !!facts?.msme?.category,
    by =
      paper.msmeOn ??
      (msme
        ? offset(paper.receivedOn, settingOf(s, paper.project, "ctr.msme_days"))
        : null),
    dueOn = by && (!paper.dueOn || by < paper.dueOn) ? by : paper.dueOn,
    critical = criticalMark(s, paper.partner.code, paper.project, day),
    priority =
      spec.priority ?? (by ? "MSME" : critical ? "CRITICAL" : "DUE"),
    late = dueOn && dueOn < day ? apart(dueOn, day) : 0,
    bank = accountHold(s, paper.partner.code, day);
  return {
    source,
    sourceLabel: spec.label,
    ...paper,
    dueOn,
    priority,
    critical: critical && { reason: critical.reason, endsOn: critical.ends_on },
    lateDays: late,
    paidPaise: paid + (paper.beforePaise ?? 0),
    openPaise: open - own,
    leftPaise: left,
    // What may go now: the part kept back stays with us.
    readyPaise: Math.max(0, left - paper.keptPaise),
    holds: [...paper.holds, ...(bank ? [bank] : [])],
  };
}
const order = (a, b) =>
  priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority) ||
  (a.dueOn ?? "").localeCompare(b.dueOn ?? "") ||
  a.partner.name.localeCompare(b.partner.name) ||
  a.no.localeCompare(b.no);
/** Everything that is owed on a day, in the order of payment. */
export const owed = (g, codes, day) =>
  [...sources]
    .flatMap(([source, spec]) =>
      spec.list(g, codes).map((p) => payable(g, source, p, day)),
    )
    .filter((r) => r.leftPaise > 0)
    .sort(order);
export const readOne = (g, source, id, day, options) => {
  const paper = sources.get(source)?.one(g, String(id));
  check(paper, 404, "Paper not found");
  check(g.codes.includes(paper.project), 403, "Payments access denied");
  return payable(g, source, paper, day, options);
};
/** What is owed and stands in no proposal: the queue of Accounts. */
export function toPay(deps, a, q = {}) {
  const g = payScope(deps, a),
    codes = payProjects(g, q.projectId),
    day = today(deps),
    rows = owed(g, codes, day),
    sum = (list, k) => list.reduce((n, r) => n + r[k], 0),
    ready = rows.filter((r) => !r.holds.length && r.readyPaise > 0),
    // A bill that the approvers still have waits. It is not held.
    held = rows.filter((r) => r.holds.length && r.holds[0].key !== "APPROVAL");
  return {
    projects: g.projects,
    day,
    rows: rows.map(publicRow),
    totals: {
      leftPaise: sum(rows, "leftPaise"),
      readyPaise: sum(ready, "readyPaise"),
      ready: ready.length,
      held: held.length,
      heldPaise: sum(held, "leftPaise"),
      latePaise: sum(
        rows.filter((r) => r.lateDays),
        "leftPaise",
      ),
    },
    drafts: openRuns(g.s, codes, a),
    canCreate: codes.some((c) => can(a, payCreate, { projectId: c })),
  };
}
const openRuns = (s, codes, a) =>
  s
    .all(
      "SELECT id,number,projects FROM fin_pay_runs WHERE company_id=? AND state IN ('DRAFT','RETURNED') AND created_by=? AND deleted_at IS NULL ORDER BY number DESC",
      s.c,
      a.userId,
    )
    .map((r) => ({ id: r.id, number: r.number, projects: JSON.parse(r.projects) }));
export const publicRow = ({ partner, beforePaise, ...r }) => ({
  ...r,
  partnerCode: partner.code,
  partnerName: partner.name,
});
/** Marks a supplier or a subcontractor as critical for a project up to a day. */
export function markCritical(deps, a, b) {
  const g = payScope(deps, a, payCreate),
    { s } = g;
  check(g.codes.includes(b?.projectId), b?.projectId ? 403 : 422, b?.projectId ? "Payments access denied" : "Choose one project");
  check(partnerTax(s, String(b.partnerCode ?? ""), today(deps)), 422, "Choose a supplier of the partner master");
  const old = criticalMark(s, b.partnerCode, b.projectId, today(deps));
  if (b.critical === false) {
    check(old, 409, "This supplier is not marked as critical");
    s.save("fin_pay_critical", { ends_on: offset(today(deps), -1) }, old);
    return { critical: null };
  }
  const reason = String(b.reason ?? "").trim();
  check(reason.length >= 10 && reason.length <= 500, 422, "Give the reason in 10 letters or more");
  check(date(b.endsOn) && b.endsOn >= today(deps), 422, "Choose an end date from today");
  s.save(
    "fin_pay_critical",
    { partner_code: b.partnerCode, project_id: b.projectId, reason, ends_on: b.endsOn },
    old,
  );
  return { critical: { reason, endsOn: b.endsOn } };
}
// ---------- an advance to a supplier ----------
/** An advance on an approved order. The TDS is due at the payment. A receipt
 * that is named must have its order: nobody pays on material without one. */
export function advanceOf(g, b, day) {
  const { s } = g,
    o = s.find("proc_orders", String(b?.orderId ?? "")),
    vendor = o && s.find("mdm_catalog", o.vendor_id);
  check(o && vendor, 422, "Choose an order");
  check(g.codes.includes(o.project_id), 403, "Payments access denied");
  check(["APPROVED", "ISSUED"].includes(o.state), 409, "The order is not approved");
  if (b.grnId) {
    const grn = s.find("inv_grns", String(b.grnId));
    check(grn?.project_id === o.project_id, 422, "Choose a receipt of this project");
    check(grn.kind !== "AWAITED" || grn.settled_on, 409, "PO not ready: the receipt still waits for its order");
  }
  check(Number.isSafeInteger(b.amountPaise) && b.amountPaise > 0, 422, "Enter the amount");
  const worth = s.one(
      "SELECT coalesce(sum(taxable_paise),0) n FROM proc_order_lines WHERE company_id=? AND order_id=? AND deleted_at IS NULL",
      s.c,
      o.id,
    ).n,
    given = s.one(
      "SELECT coalesce(sum(settled_paise),0) n FROM fin_pay_lines WHERE company_id=? AND source='PO_ADVANCE' AND order_id=? AND state IN ('OPEN','PAID') AND deleted_at IS NULL",
      s.c,
      o.id,
    ).n;
  check(given + b.amountPaise <= worth, 422, "The advances are more than the value of the order");
  const kind = ["HIRE", "SERVICE"].includes(o.type) ? o.type : "GOODS",
    code = defaultSection(s, kind, partnerTax(s, vendor.code, day)) || null,
    tds = tdsOf(s, {
      projectId: o.project_id,
      partnerCode: vendor.code,
      code,
      day,
      amountPaise: b.amountPaise,
      orderId: o.id,
      bill: false,
    });
  check(!tds.missing, 409, "No TDS rate in force");
  const hold = accountHold(s, vendor.code, day);
  return {
    source: "PO_ADVANCE",
    order: o,
    partner: { code: vendor.code, name: vendor.name },
    project: o.project_id,
    amountPaise: b.amountPaise,
    tds,
    hold,
  };
}
