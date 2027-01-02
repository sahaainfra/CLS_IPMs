// The mobilisation advance of the client (ERP-135): an instalment that Accounts enters from
// the bank statement and the Accounts Manager approves, how it goes back with the bills,
// and when the billing plan will have cleared it. bill_advances (Step 11) stays the one
// register: a row comes into it with the approval and not before.
import {
  advanceType,
  deductionFlag as flag,
  deductionsPath,
  homeView,
  receiptRecord,
} from "../../../shared/bill.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { check } from "../eng/validators.js";
import { rows } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { advanceRecovery, shareOf, sum } from "./calc.js";
import { receivedAdvances, takenSoFar } from "./deductions.js";
import { postMoney } from "./events.js";
import { planMonths } from "./figures.js";
import { releasedPaise } from "./guaranteeWords.js";
import { contractRules } from "./options.js";
import {
  billProjects,
  billScope,
  clientPaper,
  contractNumber,
  dayOf,
  linkPaper,
  may,
  online,
  textOf,
  whole,
} from "./service.js";
const table = "bill_advance_receipts",
  parse = JSON.parse;
// ---------- an instalment that came ----------
const guaranteeAsked = (contract) => {
  const terms = parse(contract.terms || "{}")["Mobilisation advance"];
  return !!(terms && typeof terms === "object" && terms.Guarantee);
};
const guaranteesOf = (g) =>
  rows(g.s, "proj_guarantees", g.projectId)
    .filter((x) => x.kind === "ADVANCE")
    .map((x) => ({ id: x.id, number: x.number, amountPaise: x.amount_paise, validTo: x.valid_to, ended: !!x.valid_to && x.valid_to < g.day }));
const waitingRows = (g) =>
  g.s.all(
    "SELECT * FROM bill_advance_receipts WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY received_on,reference",
    g.s.c,
    g.projectId,
  );
// The contract says how much advance there is; what was received and what waits counts.
function roomLeft(g, contract, terms) {
  const all = shareOf(terms.valuePaise, contract.advance_bp ?? 0),
    there = sum(receivedAdvances(g), "amount_paise") + sum(waitingRows(g).filter((r) => r.state === "SUBMITTED"), "amount_paise");
  return { allPaise: all, leftPaise: Math.max(0, all - there) };
}
export function recordAdvance(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, receiptRecord, flag),
    { contract, terms } = contractRules(g),
    bankRef = textOf(b.bankRef, "Enter the bank reference (UTR)", { needed: true, most: 60 }),
    file = b.adviceFileId ? clientPaper(g, b.adviceFileId, "Attach the payment advice") : null,
    { allPaise, leftPaise } = roomLeft(g, contract, terms);
  check(allPaise, 422, "The contract has no mobilisation advance");
  check(whole(b.amountPaise, 1), 422, "Enter the amount");
  check(b.amountPaise <= leftPaise, 422, "This is more than the advance of the contract");
  check(!guaranteeAsked(contract) || b.guaranteeId, 422, "Choose the bank guarantee of this advance");
  const guarantee = b.guaranteeId ? guaranteesOf(g).find((x) => x.id === b.guaranteeId) : null;
  check(!b.guaranteeId || (guarantee && !guarantee.ended), 422, "Choose a bank guarantee that is in force");
  check(
    !g.s.one(
      `SELECT 1 FROM bill_receipts WHERE company_id=?1 AND bank_ref=?2 AND deleted_at IS NULL
       UNION ALL SELECT 1 FROM bill_advance_receipts WHERE company_id=?1 AND bank_ref=?2 AND state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL`,
      g.s.c,
      bankRef,
    ),
    409,
    "This bank reference is recorded already",
  );
  return atomic(deps.db, () => {
    const reference = contractNumber(g, table, g.projectId + "/ADV"),
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        received_on: dayOf(b.receivedOn, "Check the day", { needed: true, latest: g.day }),
        amount_paise: b.amountPaise,
        bank_ref: bankRef,
        guarantee_id: guarantee?.id ?? null,
        advice_file_id: file,
      });
    if (file) linkPaper(g, table, id, file, reference, key);
    sendForApproval(g, { type: advanceType, id, number: reference, amount: b.amountPaise }, key);
    return receiptView(g, g.s.find(table, id));
  });
}
const receiptView = (g, r) => ({
  id: r.id,
  reference: r.reference,
  receivedOn: r.received_on,
  amountPaise: r.amount_paise,
  bankRef: r.bank_ref,
  state: r.state,
  sentBack: r.sent_back,
  guarantee: r.guarantee_id ? g.s.find("proj_guarantees", r.guarantee_id)?.number : null,
});
function approve(deps, x, row) {
  const g = billScope(deps, x.actor, x.projectId, homeView, flag),
    activation = g.s.one(
      "SELECT id FROM proj_amendments WHERE company_id=? AND project_id=? AND kind='ACTIVATE' AND status='APPROVED' AND deleted_at IS NULL ORDER BY ordinal LIMIT 1",
      g.s.c,
      g.projectId,
    );
  check(activation, 409, "Approve the contract first");
  const id = g.s.save("bill_advances", {
    project_id: g.projectId,
    contract_id: row.contract_id,
    direction: "received",
    reference: row.reference,
    received_on: row.received_on,
    amount_paise: row.amount_paise,
    recovered_paise: 0,
    balance_on: row.received_on,
    activation_id: activation.id,
  });
  g.s.save(table, { state: "APPROVED", advance_id: id }, row);
  postMoney(g, "advance_received", {
    docType: advanceType,
    docId: row.id,
    docNo: row.reference,
    postingDate: row.received_on,
    amountPaise: row.amount_paise,
    party: g.s.find("proj_contracts", row.contract_id).client_code,
  });
}
export const advanceResolver = (deps) =>
  paperResolver(deps, {
    type: advanceType,
    table,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => `${deductionsPath}?project=${x.project_id}`,
    approved: (g, row) => approve(deps, g, row),
    returned: (g, row, remark) =>
      g.s.save(table, { state: remark ? "RETURNED" : "WITHDRAWN", sent_back: remark ?? null }, row),
    send: () => check(false, 409, "Enter the advance again"),
  });
// ---------- what each bill took ----------
// The figures that count for a bill: what the client certified once it is accepted, and
// until then what the bill itself says.
function billsWith(g) {
  return g.s
    .all(
      `SELECT b.id,b.reference,b.state,b.period_to,b.gross_paise,b.certified_paise,coalesce(c.deductions_json,b.deductions_json) lines FROM bill_bills b
       LEFT JOIN bill_certifications c ON c.bill_id=b.id AND c.stage='CERTIFIED' AND c.state='ACCEPTED' AND c.deleted_at IS NULL
       WHERE b.company_id=? AND b.project_id=? AND b.bill_kind_detail<>'ESCALATION' AND b.state IN ('IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') AND b.deleted_at IS NULL ORDER BY b.period_to,b.reference`,
      g.s.c,
      g.projectId,
    )
    .map((b) => {
      const of = (kind) => sum(parse(b.lines).filter((l) => l.kind === kind));
      return {
        billId: b.id,
        bill: b.reference,
        periodTo: b.period_to,
        state: b.state,
        grossPaise: b.certified_paise ?? b.gross_paise,
        advancePaise: of("ADVANCE"),
        retentionPaise: of("RETENTION"),
        securityPaise: of("SECURITY"),
      };
    });
}
// The rows of a register with the bills that have no line here, so that the rows always
// add up to the total of the ledger.
const withBefore = (list, key, totalPaise) => {
  const rows = list.filter((b) => b[key]).map((b) => ({ billId: b.billId, bill: b.bill, periodTo: b.periodTo, state: b.state, grossPaise: b.grossPaise, amountPaise: b[key] })),
    before = totalPaise - sum(rows);
  return [...(before ? [{ billId: null, bill: null, amountPaise: before }] : []), ...rows];
};
// Month by month of the billing plan (Step 12): what the next bills take back, by the same
// arithmetic as a bill, until nothing is outstanding.
export function recoverySchedule(g, terms, lastMonth) {
  if (!terms.recovery) return { months: [], clearedIn: null, leftPaise: null };
  const before = takenSoFar(g),
    months = [];
  let billedPaise = before.billedPaise,
    outstandingPaise = before.advanceOutstandingPaise;
  for (const m of planMonths(g).toSorted((a, b) => a.month.localeCompare(b.month))) {
    if (!outstandingPaise) break;
    if ((lastMonth && m.month <= lastMonth) || !m.billing_paise) continue;
    const amountPaise = advanceRecovery({
      ...terms.recovery,
      grossPaise: m.billing_paise,
      billedPaise,
      valuePaise: terms.valuePaise,
      advancePaise: before.advancePaise,
      outstandingPaise,
    });
    billedPaise += m.billing_paise;
    outstandingPaise -= amountPaise;
    months.push({ month: m.month, plannedPaise: m.billing_paise, amountPaise, outstandingPaise });
  }
  return {
    months,
    clearedIn: outstandingPaise ? null : (months.at(-1)?.month ?? null),
    leftPaise: outstandingPaise,
  };
}
// The month in which the billing plan clears the advance, or null.
export const clearedIn = (g, terms) => recoverySchedule(g, terms, billsWith(g).at(-1)?.periodTo.slice(0, 7)).clearedIn;
const shownBills = (g) =>
  g.s
    .all(
      "SELECT id,reference,revision,state FROM bill_bills WHERE company_id=? AND project_id=? AND gross_paise>0 AND state NOT IN ('SUPERSEDED','WITHDRAWN') AND deleted_at IS NULL ORDER BY (state='SUBMITTED') DESC,(bill_kind_detail='ESCALATION'),period_to DESC,reference DESC LIMIT 60",
      g.s.c,
      g.projectId,
    )
    .map((b) => ({ id: b.id, reference: b.reference, revision: b.revision, state: b.state }));
export function projectSummary(g) {
  const { contract, terms, opt } = contractRules(g),
    before = takenSoFar(g),
    bills = billsWith(g),
    received = receivedAdvances(g).toSorted((a, b) => a.received_on.localeCompare(b.received_on)),
    takenPaise = before.advancePaise - before.advanceOutstandingPaise,
    // The limit counts what was deducted, also after a part of it came back (ERP-140).
    held = (key, totalPaise, bp, limitPaise, released) => ({
      bp,
      limitPaise,
      deductedPaise: totalPaise,
      releasedPaise: released,
      heldPaise: totalPaise - released,
      leftPaise: limitPaise == null ? null : Math.max(0, limitPaise - totalPaise),
      rows: withBefore(bills, key, totalPaise),
    });
  return {
    projectId: g.projectId,
    projectName: g.projects[0].name,
    contractNo: contract.contract_no,
    // The bills whose deductions can be read, the newest first. The page opens with the one
    // that the client has.
    bills: shownBills(g),
    advance: {
      bp: contract.advance_bp || null,
      recovery: terms.recovery,
      recoveryRule: contract.recovery_band || null,
      interest: terms.advanceInterest ? contract.advance_interest : null,
      interestBp: terms.advanceInterestBp,
      receivedPaise: before.advancePaise,
      recoveredPaise: takenPaise,
      outstandingPaise: before.advanceOutstandingPaise,
      received: received.map((r, i) => ({
        id: r.id,
        no: i + 1,
        reference: r.reference,
        receivedOn: r.received_on,
        amountPaise: r.amount_paise,
      })),
      // What Accounts entered and nobody approved yet, or what came back.
      waiting: waitingRows(g).filter((r) => r.state !== "APPROVED" && r.state !== "WITHDRAWN").map((r) => receiptView(g, r)),
      rows: withBefore(bills, "advancePaise", takenPaise),
      schedule: recoverySchedule(g, terms, bills.at(-1)?.periodTo.slice(0, 7)),
      guarantees: guaranteesOf(g),
      roomPaise: roomLeft(g, contract, terms).leftPaise,
    },
    secured: { on: opt("secured_advance") === true, bp: terms.securedBp, outstandingPaise: before.securedOutstandingPaise },
    retention: held("retentionPaise", before.retentionPaise, terms.retentionBp || null, terms.retentionLimitPaise, releasedPaise(g, "RETENTION")),
    security: held("securityPaise", before.securityPaise, terms.securityBp || null, terms.securityLimitPaise, releasedPaise(g, "SECURITY")),
    can: { advance: may(g, receiptRecord) },
  };
}
export function getAdvancesSummary(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag));
  return { today: scopes[0].day, docType: advanceType, projects: scopes.map(projectSummary) };
}
export const routes = [
  ["get", "/bill/advances-summary", homeView, getAdvancesSummary],
  ["post", "/bill/advance-receipts", receiptRecord, recordAdvance, 201],
];
